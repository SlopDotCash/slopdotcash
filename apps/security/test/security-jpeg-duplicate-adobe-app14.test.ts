// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const segment = (marker: number, data: ReadonlyArray<number>): number[] => [
  0xff,
  marker,
  (data.length + 2) >> 8,
  (data.length + 2) & 0xff,
  ...data,
];
const text = (value: string): number[] => [...new TextEncoder().encode(value)];
// Adobe APP14 ("Adobe" + version 100 + two flag words + transform) vs a non-Adobe APP14.
const adobe = segment(0xee, [...text("Adobe"), 0, 100, 0, 0, 0, 0, 1]);
const adobeAlt = segment(0xee, [...text("Adobe"), 0, 100, 0, 0, 0, 0, 2]);
const nonAdobe = segment(0xee, [...text("Other"), 0, 100, 0, 0, 0, 0, 1]);
const comment = segment(0xfe, text("note"));
const sof = segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const sos = segment(0xda, [1, 1, 0, 0, 63, 0]);
const jpeg = (before: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...before.flatMap((part) => [...part]), ...sof, ...sos, 0x00, 0x11, 0x22, 0xff, 0xd9]);

describe('scanner JPEG duplicate Adobe APP14 (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when it carries at most one Adobe APP14 segment", () => {
    expect(wellFormedImage("a.jpg", jpeg([]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([adobe]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([adobe, nonAdobe]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([nonAdobe, nonAdobe]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([adobe, adobeAlt]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([adobe, comment, adobe]))).toBeNull();
  });
});
