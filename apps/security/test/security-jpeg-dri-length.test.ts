// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JPEG DRI segment (marker 0xDD) holds exactly one two-byte restart
// interval, so its segment length is always 4 (length bytes included).
const segment = (marker: number, data: ReadonlyArray<number>): number[] => [
  0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data,
];
const jpeg = (dri: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    ...segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    ...segment(0xdd, dri),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    0x00, 0xff, 0xd9,
  ]);

describe('scanner JPEG DRI length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its DRI segment holds one two-byte restart interval", () => {
    expect(wellFormedImage("a.jpg", jpeg([0, 0]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([0, 8]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0, 8, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0, 8, 0, 0]))).toBeNull();
  });
});
