// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Uint8Array): Uint8Array => {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set([...type].map((char) => char.charCodeAt(0)), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
};
const concatBytes = (parts: ReadonlyArray<Uint8Array>): Uint8Array => Uint8Array.from(parts.flatMap((part) => [...part]));
const signature = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ihdr = chunk("IHDR", Uint8Array.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]));
const iend = chunk("IEND", new Uint8Array());
const png = (...idat: ReadonlyArray<Uint8Array>): Uint8Array => concatBytes([signature, ihdr, ...idat, iend]);

describe('scanner PNG image data (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when an IDAT chunk carries image data", () => {
    // A complete zlib stream (1x1 scanline), whole and split across IDATs.
    const stream = Uint8Array.from([0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0x00, 0x00, 0x03, 0x01, 0x01, 0x00]);
    expect(wellFormedImage("a.png", png(chunk("IDAT", stream)))).toBe("png");
    expect(wellFormedImage("a.png", png(chunk("IDAT", stream.subarray(0, 1)), chunk("IDAT", stream.subarray(1))))).toBe("png");
    // Truncated/garbled zlib payloads carry no image data.
    expect(wellFormedImage("a.png", png(chunk("IDAT", Uint8Array.from([0x78]))))).toBeNull();
    expect(wellFormedImage("a.png", png(chunk("IDAT", new Uint8Array()), chunk("IDAT", Uint8Array.from([0x78]))))).toBeNull();
    expect(wellFormedImage("a.png", png(chunk("IDAT", Uint8Array.from([0x78, 0x9c, 0x63, 0x00]))))).toBeNull();
    expect(wellFormedImage("a.png", png(chunk("IDAT", Uint8Array.from([0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]))))).toBeNull();
    // Header + empty deflate payload (Adler-32 of empty input).
    expect(wellFormedImage("a.png", png(chunk("IDAT", Uint8Array.from([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01]))))).toBeNull();
    expect(wellFormedImage("a.png", png(chunk("IDAT", new Uint8Array())))).toBeNull();
    expect(wellFormedImage("a.png", png(chunk("IDAT", new Uint8Array()), chunk("IDAT", new Uint8Array())))).toBeNull();
    expect(wellFormedImage("a.png", png())).toBeNull();
  });
});
