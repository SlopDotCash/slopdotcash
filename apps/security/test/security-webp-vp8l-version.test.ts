// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Lossless WebP whose VP8L header packs (width-1) in 14 bits, (height-1) in
// 14 bits, an alpha flag, and a 3-bit version number that must be 0.
const webp = (width: number, height: number, alpha: number, version: number): Uint8Array => {
  const packed = ((width - 1) | ((height - 1) << 14) | (alpha << 28) | (version << 29)) >>> 0;
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 18, 0, 0, 0, // RIFF, size 18
    0x57, 0x45, 0x42, 0x50, // WEBP
    0x56, 0x50, 0x38, 0x4c, 5, 0, 0, 0, // VP8L chunk, size 5
    0x2f, packed & 0xff, (packed >> 8) & 0xff, (packed >> 16) & 0xff, (packed >> 24) & 0xff,
    0, // pad to even chunk size
  ]);
};

describe('scanner WebP VP8L version (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a lossless WebP as media only when its VP8L version number is 0", () => {
    expect(wellFormedImage("a.webp", webp(1, 1, 0, 0))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(1, 1, 1, 0))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(2, 2, 0, 0))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(1, 1, 0, 1))).toBeNull();
    expect(wellFormedImage("a.webp", webp(1, 1, 0, 7))).toBeNull();
    expect(wellFormedImage("a.webp", webp(1, 1, 1, 2))).toBeNull();
  });
});
