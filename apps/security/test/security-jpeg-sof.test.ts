// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const jpeg = (sofLength: number, components: number): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, (sofLength >> 8) & 0xff, sofLength & 0xff,
    8, 0, 1, 0, 1, components,
    ...Array.from({ length: Math.max(0, sofLength - 8) }, (_, i) => i + 1),
    0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0,
    0x00,
    0xff, 0xd9,
  ]);

describe('scanner JPEG SOF structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its SOF length matches its component count", () => {
    expect(wellFormedImage("a.jpg", jpeg(11, 1))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(17, 3))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(11, 3))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(17, 1))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(8, 0))).toBeNull();
  });
});
