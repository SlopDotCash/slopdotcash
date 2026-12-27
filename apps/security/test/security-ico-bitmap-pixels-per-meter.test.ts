// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal 1x1 32bpp ICO whose bitmap is a 40-byte BITMAPINFOHEADER plus
// 4 bytes of XOR mask and 4 bytes of AND mask. BITMAPINFOHEADER's
// biXPelsPerMeter/biYPelsPerMeter (offsets 24/28) are the target device's
// horizontal/vertical resolution in pixels per meter: zero (unspecified)
// or a positive resolution, never negative.
const le16 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff];
const le32 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff];
const ico = (xPels: number, yPels: number): Uint8Array => {
  const bitmap = [
    ...le32(40), ...le32(1), ...le32(2), ...le16(1), ...le16(32),
    ...le32(0), ...le32(0), ...le32(xPels), ...le32(yPels), ...le32(0), ...le32(0),
    0, 0, 0, 255, 0, 0, 0, 0,
  ];
  const entry = [1, 1, 0, 0, ...le16(1), ...le16(32), ...le32(bitmap.length), ...le32(22)];
  return new Uint8Array([...le16(0), ...le16(1), ...le16(1), ...entry, ...bitmap]);
};

describe('scanner ICO bitmap resolution (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an ICO as media only when its bitmap resolution is not negative", () => {
    expect(wellFormedImage("a.ico", ico(0, 0))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(2835, 2835))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(-1, 2835))).toBeNull();
    expect(wellFormedImage("a.ico", ico(2835, -2835))).toBeNull();
    expect(wellFormedImage("a.ico", ico(-2147483648, -1))).toBeNull();
  });
});
