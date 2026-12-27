// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// An Adobe APP14 segment is "Adobe" + version + two flag words + a transform
// byte, and only three transform values are defined: 0 (RGB/CMYK), 1 (YCbCr)
// and 2 (YCCK). Any other value names no colour transform a decoder can apply.
const seg = (marker: number, data: number[]): number[] => [0xff, marker, 0, data.length + 2, ...data];
const adobe = (transform: number): number[] => [...new TextEncoder().encode("Adobe"), 0, 100, 0, 0, 0, 0, transform];
const sof = seg(0xc0, [8, 0, 1, 0, 1, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const sos = seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);
const jpg = (app14: number[] | null): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...(app14 === null ? [] : seg(0xee, app14)), ...sof, ...sos, 0x00, 0xff, 0xd9]);

describe('scanner JPEG Adobe APP14 transform (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when an Adobe APP14 transform byte is 0, 1 or 2", () => {
    expect(wellFormedImage("a.jpg", jpg(null))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg(adobe(0)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg(adobe(1)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg(adobe(2)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg(adobe(3)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg(adobe(255)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([1, 2, 3]))).toBe("jpeg");
  });
});
