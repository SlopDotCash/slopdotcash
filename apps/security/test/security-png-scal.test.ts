// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (tag: string, data: Uint8Array): Uint8Array => {
  const out = new Uint8Array(12 + data.length);
  new DataView(out.buffer).setUint32(0, data.length);
  out.set(new TextEncoder().encode(tag), 4);
  out.set(data, 8);
  new DataView(out.buffer).setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
};
const scal = (unit: number, width: string, height: string): Uint8Array =>
  new Uint8Array([unit, ...new TextEncoder().encode(width), 0, ...new TextEncoder().encode(height)]);
const png = (body: Uint8Array | null): Uint8Array => {
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 1);
  new DataView(ihdr.buffer).setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts = [chunk("IHDR", ihdr)];
  if (body !== null) parts.push(chunk("sCAL", body));
  parts.push(chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1])), chunk("IEND", new Uint8Array(0)));
  const joined = parts.flatMap((part) => [...part]);
  const out = new Uint8Array(8 + joined.length);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  out.set(joined, 8);
  return out;
};

describe("PNG sCAL", () => {
  it.each([
    ["unit 1, 1.5 by 2", png(scal(1, "1.5", "2")), "png"],
    ["unit 2, .5 by 1e2", png(scal(2, ".5", "1e2")), "png"],
    ["no sCAL", png(null), "png"],
    ["unit 0", png(scal(0, "1", "1")), null],
    ["unit 3", png(scal(3, "1", "1")), null],
    ["zero width", png(scal(1, "0", "1")), null],
    ["negative height", png(scal(1, "1", "-1")), null],
    ["non-numeric width", png(scal(1, "abc", "1")), null],
    ["missing separator", png(new Uint8Array([1, ...new TextEncoder().encode("11")])), null],
    ["empty height", png(scal(1, "1", "")), null],
    ["extra separator", png(new Uint8Array([1, 0x31, 0, 0x31, 0, 0x31])), null],
  ] as const)("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.png", bytes)).toBe(want);
  });
});
