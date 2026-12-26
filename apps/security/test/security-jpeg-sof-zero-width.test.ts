// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Frame header: precision 8, height 1, width, then three components.
const jpeg = (width: number, marker = 0xc0, sofLength = 17): Uint8Array => {
  const frame = [8, 0, 1, (width >> 8) & 0xff, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const sof = [0xff, marker, (sofLength >> 8) & 0xff, sofLength & 0xff, ...frame.slice(0, sofLength - 2)];
  const sos = [0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0];
  return new Uint8Array([0xff, 0xd8, ...sof, ...sos, 0x00, 0xff, 0xd9]);
};

describe('scanner JPEG frame width (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its frame header carries a nonzero width", () => {
    expect(wellFormedImage("a.jpg", jpeg(1))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0, 0xc2))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(1, 0xc0, 2))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(1, 0xc0, 7))).toBeNull();
  });
});
