// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal 1x1 PNGs. The PNG specification requires the PLTE palette chunk
// to appear before the first IDAT chunk: the image data is palette indices,
// so a palette that only arrives after the data cannot define them.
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
const png = (order: string[]): Uint8Array => {
  const parts: Record<string, number[]> = {
    IHDR: chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 3, 0, 0, 0]),
    PLTE: chunk("PLTE", [0, 0, 0, 255, 255, 255]),
    IDAT: chunk("IDAT", [0]),
    IEND: chunk("IEND", []),
  };
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...order.flatMap((type) => parts[type] ?? [])]);
};

describe('scanner PNG PLTE order (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when PLTE precedes the first IDAT", () => {
    expect(wellFormedImage("a.png", png(["IHDR", "PLTE", "IDAT", "IEND"]))).toBe("png");
    expect(wellFormedImage("a.png", png(["IHDR", "IDAT", "PLTE", "IEND"]))).toBeNull();
    expect(wellFormedImage("a.png", png(["IHDR", "IDAT", "IDAT", "PLTE", "IEND"]))).toBeNull();
  });
});
