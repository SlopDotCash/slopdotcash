// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const jpeg = (precision: number): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x11, precision, 0x00, 0x01, 0x00, 0x01, 0x03,
    0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11,
    0x00, 0x3f, 0x00,
    0x7f,
    0xff, 0xd9,
  ]);

describe('scanner JPEG frame precision (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a DCT JPEG as media only when its frame names a real sample precision", () => {
    expect(wellFormedImage("a.jpg", jpeg(8))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(12))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(7))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(16))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(255))).toBeNull();
  });
});
