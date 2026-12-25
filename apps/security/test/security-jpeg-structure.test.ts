// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const sof = (width: number, height: number): number[] => [0xff, 0xc0, 0, 11, 8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0];
const sos = (selector: number): number[] => [0xff, 0xda, 0, 8, 1, selector, 0, 0, 63, 0];
const jpeg = (...parts: number[][]): Uint8Array => new Uint8Array([0xff, 0xd8, ...parts.flat(), 0x11, 0xff, 0xd9]);

describe('scanner JPEG structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when one frame header names a real image and its scan names that frame", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof(1, 1), sos(1)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([0xff, 0xc0, 0, 2], [0xff, 0xda, 0, 2]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof(0, 1), sos(1)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof(1, 0), sos(1)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof(1, 1), sof(9, 9), sos(1)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof(1, 1), sos(9)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof(1, 1), [0xff, 0xda, 0, 2]))).toBeNull();
  });
});
