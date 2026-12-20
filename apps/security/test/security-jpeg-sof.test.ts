// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const jpeg = (width: number, components: number, sofLength = 8 + 3 * components): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, sofLength >> 8, sofLength & 0xff, 8, 0, 1, width >> 8, width & 0xff, components,
    ...Array.from({ length: Math.max(0, sofLength - 8) }, (_, i) => i + 1),
    0xff, 0xda, 0, 8, 1, 1, 0x11, 0, 0x3f, 0,
    0x11,
    0xff, 0xd9,
  ]);

describe('scanner JPEG frame header (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its frame header names a width and the components it carries", () => {
    expect(wellFormedImage("a.jpg", jpeg(1, 1))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0, 1))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(1, 0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(1, 3, 11))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(1, 1, 2))).toBeNull();
  });
});
