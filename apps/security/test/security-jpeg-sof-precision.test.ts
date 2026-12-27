// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const seg = (marker: number, data: ReadonlyArray<number>): number[] => [0xff, marker, 0, data.length + 2, ...data];
const sof = (marker: number, precision: number): number[] => seg(marker, [precision, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const sos = seg(0xda, [1, 1, 0, 0, 63, 0]);
const jpeg = (marker: number, precision: number): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...sof(marker, precision), ...sos, 0x00, 0xff, 0xd9]);

describe('scanner JPEG SOF precision (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its frame sample precision fits the frame type", () => {
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 8))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0xc1, 12))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0xc2, 8))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0xc3, 2))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0xc3, 16))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 12))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc1, 9))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc2, 16))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc3, 1))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc3, 17))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xcf, 255))).toBeNull();
    expect(wellFormedImage("a.jpg", new Uint8Array([0xff, 0xd8, ...seg(0xc0, []), ...sos, 0x00, 0xff, 0xd9]))).toBeNull();
  });
});
