// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A PNG sRGB chunk holds exactly one byte: the rendering intent, 0-3
// (perceptual, relative colorimetric, saturation, absolute colorimetric).
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: ReadonlyArray<number>): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: ReadonlyArray<number>): number[] => {
  const body = [...type].map((char) => char.charCodeAt(0)).concat(data);
  const crc = crc32(body);
  return [
    (data.length >>> 24) & 0xff, (data.length >>> 16) & 0xff, (data.length >>> 8) & 0xff, data.length & 0xff,
    ...body,
    (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff,
  ];
};
const png = (srgb: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
    ...chunk("sRGB", srgb),
    ...chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0, 0, 0, 2, 0, 1]),
    ...chunk("IEND", []),
  ]);

describe('scanner PNG sRGB rendering intent (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its sRGB chunk is one rendering-intent byte, 0-3", () => {
    expect(wellFormedImage("a.png", png([0]))).toBe("png");
    expect(wellFormedImage("a.png", png([3]))).toBe("png");
    expect(wellFormedImage("a.png", png([4]))).toBeNull();
    expect(wellFormedImage("a.png", png([255]))).toBeNull();
    expect(wellFormedImage("a.png", png([]))).toBeNull();
    expect(wellFormedImage("a.png", png([0, 0]))).toBeNull();
  });
});
