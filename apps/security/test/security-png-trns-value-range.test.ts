// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal 1x1 PNGs. For grayscale (color type 0) and truecolor (2), the
// tRNS transparent sample values are stored as 16-bit values but must lie
// in the range 0 to 2^bitDepth - 1 for the IHDR bit depth. A value above
// that maximum names a sample that cannot occur in the image.
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: number[]): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: number[]): number[] => {
  const head = [...type].map((c) => c.charCodeAt(0));
  const crc = crc32([...head, ...data]);
  const length = data.length;
  return [length >>> 24, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff, ...head, ...data, crc >>> 24, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff];
};
const png = (depth: number, color: number, trns: number[]): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, depth, color, 0, 0, 0]),
    ...(color === 3 ? chunk("PLTE", [0, 0, 0, 255, 255, 255]) : []),
    ...chunk("tRNS", trns),
    ...chunk("IDAT", [0]),
    ...chunk("IEND", []),
  ]);

describe('scanner PNG tRNS value range (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its tRNS sample values fit the IHDR bit depth", () => {
    expect(wellFormedImage("a.png", png(8, 0, [0, 255]))).toBe("png");
    expect(wellFormedImage("a.png", png(16, 0, [255, 255]))).toBe("png");
    expect(wellFormedImage("a.png", png(8, 2, [0, 255, 0, 0, 0, 255]))).toBe("png");
    expect(wellFormedImage("a.png", png(8, 3, [0, 128]))).toBe("png");
    expect(wellFormedImage("a.png", png(8, 0, [1, 0]))).toBeNull();
    expect(wellFormedImage("a.png", png(1, 0, [0, 2]))).toBeNull();
    expect(wellFormedImage("a.png", png(8, 2, [0, 0, 1, 0, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.png", png(8, 0, [1, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.png", png(8, 2, [0, 0]))).toBeNull();
  });
});
