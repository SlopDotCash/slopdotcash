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
const chunk = (type: string, data: Uint8Array): Uint8Array => {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)));
  return bytes;
};
// A 1x1 RGB PNG carrying the given mDCV chunks before IDAT. The PNG
// specification allows at most one mDCV chunk: it states the single
// mastering display's primaries, white point and luminance range.
const mdcv = (maxLuminance: number): Uint8Array => {
  const data = new Uint8Array(24);
  const view = new DataView(data.buffer);
  [35400, 14600, 8500, 39850, 6550, 2300, 15635, 16450].forEach((value, index) => view.setUint16(2 * index, value));
  view.setUint32(16, maxLuminance);
  view.setUint32(20, 50);
  return chunk("mDCV", data);
};
const png = (parts: ReadonlyArray<Uint8Array>, after: ReadonlyArray<Uint8Array> = []): Uint8Array => {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const all = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    ...parts,
    chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1])),
    ...after,
    chunk("IEND", new Uint8Array(0)),
  ];
  return new Uint8Array(all.flatMap((part) => [...part]));
};
const text = chunk("tEXt", new TextEncoder().encode("k\0v"));

describe('scanner PNG mDCV chunks (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when it carries at most one mDCV chunk", () => {
    expect(wellFormedImage("a.png", png([]))).toBe("png");
    expect(wellFormedImage("a.png", png([mdcv(10_000_000)]))).toBe("png");
    expect(wellFormedImage("a.png", png([text, mdcv(10_000_000)]))).toBe("png");
    expect(wellFormedImage("a.png", png([mdcv(10_000_000), mdcv(10_000_000)]))).toBeNull();
    expect(wellFormedImage("a.png", png([mdcv(10_000_000), text, mdcv(4_000_000)]))).toBeNull();
    // mDCV is exactly 24 bytes and must precede PLTE and IDAT.
    const plte = chunk("PLTE", new Uint8Array([0, 0, 0, 255, 255, 255]));
    expect(wellFormedImage("a.png", png([plte, mdcv(10_000_000)]))).toBeNull();
    expect(wellFormedImage("a.png", png([], [mdcv(10_000_000)]))).toBeNull();
    expect(wellFormedImage("a.png", png([chunk("mDCV", new Uint8Array(23))]))).toBeNull();
    expect(wellFormedImage("a.png", png([chunk("mDCV", new Uint8Array(25))]))).toBeNull();
  });
});
