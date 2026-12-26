// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JPEG SOS header (marker 0xDA) holds a one-byte scan component count
// Ns (1-4), two bytes per component, and three spectral-selection bytes,
// so its segment length is always 6 + 2 * Ns (length bytes included).
const segment = (marker: number, data: ReadonlyArray<number>): number[] => [
  0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data,
];
const jpeg = (components: number, sos: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    ...segment(0xc0, [8, 0, 1, 0, 1, components, ...Array.from({ length: components }, (_, i) => [i + 1, 0x11, 0]).flat()]),
    ...segment(0xda, sos),
    0x00, 0xff, 0xd9,
  ]);

describe('scanner JPEG SOS header length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its SOS header length matches its scan component count", () => {
    expect(wellFormedImage("a.jpg", jpeg(1, [1, 1, 0, 0, 63, 0]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(3, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(4, [4, 1, 0, 2, 0, 3, 0, 4, 0, 0, 63, 0]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(1, [0, 0, 63, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(4, [5, 1, 0, 2, 0, 3, 0, 4, 0, 5, 0, 0, 63, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(1, [1, 1, 0, 0, 63, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(2, [2, 1, 0, 0, 63, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(1, [1, 1, 0, 0, 63]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(1, []))).toBeNull();
  });
});
