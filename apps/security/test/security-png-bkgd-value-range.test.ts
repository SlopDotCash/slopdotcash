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
const u16 = (...values: number[]): Uint8Array => {
  const data = new Uint8Array(values.length * 2);
  const view = new DataView(data.buffer);
  values.forEach((value, index) => view.setUint16(index * 2, value));
  return data;
};
// A 1x1 PNG of the given IHDR depth/colour type carrying the given chunks
// before IDAT. The PNG specification requires the bKGD background value to
// name a real colour: a palette index inside PLTE for colour type 3, and
// grey/RGB samples within the IHDR bit depth for the other colour types.
const png = (depth: number, color: number, before: ReadonlyArray<Uint8Array>): Uint8Array => {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  ihdr[8] = depth;
  ihdr[9] = color;
  const all = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    ...before,
    chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1])),
    chunk("IEND", new Uint8Array(0)),
  ];
  return new Uint8Array(all.flatMap((part) => [...part]));
};
const plte2 = chunk("PLTE", new Uint8Array([0, 0, 0, 255, 255, 255]));
const bkgdIndex = (index: number) => chunk("bKGD", new Uint8Array([index]));
const bkgdSamples = (...values: number[]) => chunk("bKGD", u16(...values));

describe('scanner PNG bKGD value range (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its bKGD value names a real colour", () => {
    expect(wellFormedImage("a.png", png(8, 2, []))).toBe("png");
    expect(wellFormedImage("a.png", png(8, 3, [plte2, bkgdIndex(1)]))).toBe("png");
    expect(wellFormedImage("a.png", png(8, 0, [bkgdSamples(255)]))).toBe("png");
    expect(wellFormedImage("a.png", png(8, 2, [bkgdSamples(255, 0, 128)]))).toBe("png");
    expect(wellFormedImage("a.png", png(16, 6, [bkgdSamples(65535, 0, 256)]))).toBe("png");
    expect(wellFormedImage("a.png", png(8, 3, [plte2, bkgdIndex(2)]))).toBeNull();
    expect(wellFormedImage("a.png", png(8, 0, [bkgdSamples(256)]))).toBeNull();
    expect(wellFormedImage("a.png", png(8, 2, [bkgdSamples(0, 256, 0)]))).toBeNull();
    expect(wellFormedImage("a.png", png(8, 6, [bkgdSamples(0, 0, 65535)]))).toBeNull();
    // Wrong-length bKGD for the colour type is malformed, not unchecked:
    // greyscale form under truecolour, empty, overlong, RGB form under
    // greyscale, and a two-byte palette index.
    expect(wellFormedImage("a.png", png(8, 2, [bkgdSamples(256)]))).toBeNull();
    expect(wellFormedImage("a.png", png(8, 2, [chunk("bKGD", new Uint8Array(0))]))).toBeNull();
    expect(wellFormedImage("a.png", png(8, 2, [chunk("bKGD", new Uint8Array(7))]))).toBeNull();
    expect(wellFormedImage("a.png", png(8, 0, [bkgdSamples(0, 0, 0)]))).toBeNull();
    expect(wellFormedImage("a.png", png(8, 3, [plte2, chunk("bKGD", new Uint8Array([0, 1]))]))).toBeNull();
  });
});
