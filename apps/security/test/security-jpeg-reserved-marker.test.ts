// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const segment = (marker: number): number[] => [0xff, marker, 0, 4, 0xaa, 0xbb];

const jpeg = (before: number[] = [], afterScan: number[] = []): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    ...before,
    0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0,
    0xff, 0xda, 0, 8, 1, 1, 0x00, 0, 63, 0, 0x00,
    ...afterScan,
    0xff, 0xd9,
  ]);

describe('scanner JPEG reserved markers (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when it carries no reserved RES or JPG marker", () => {
    expect(wellFormedImage("a.jpg", jpeg())).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(segment(0xe0)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(segment(0xfe)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([0xff, 0x01]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(segment(0xdb)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(segment(0x02)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(segment(0x7f)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(segment(0xbf)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(segment(0xc8)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([], segment(0x42)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([], segment(0xc8)))).toBeNull();
  });
});
