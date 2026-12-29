// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// An Adobe APP14 segment is "Adobe" + a two-byte version (100) + two flag
// words + a transform byte. Adobe reserves both flag words: Flags0 and
// Flags1 must be zero, so a segment setting either is not an Adobe APP14
// segment a decoder can interpret.
const seg = (marker: number, data: number[]): number[] => [0xff, marker, 0, data.length + 2, ...data];
const adobe = (flags0: number, flags1: number): number[] => [
  ...new TextEncoder().encode("Adobe"),
  0,
  100,
  flags0 >> 8,
  flags0 & 0xff,
  flags1 >> 8,
  flags1 & 0xff,
  1,
];
const sof = seg(0xc0, [8, 0, 1, 0, 1, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const sos = seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);
const jpg = (app14: number[] | null): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...(app14 === null ? [] : seg(0xee, app14)), ...sof, ...sos, 0x00, 0xff, 0xd9]);

describe('scanner JPEG Adobe APP14 flags (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when an Adobe APP14 segment keeps the reserved flag bits zero", () => {
    expect(wellFormedImage("a.jpg", jpg(null))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg(adobe(0, 0)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg(adobe(1, 0)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg(adobe(0x2000, 0)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg(adobe(0x8000, 0)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg(adobe(0x4000, 0)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg(adobe(0xc000, 0)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg([...adobe(1, 0), 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([...adobe(0xc000, 0), 0]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg(adobe(0, 1)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg(adobe(0, 0xffff)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([1, 2, 3]))).toBe("jpeg");
  });
});
