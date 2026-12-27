// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal JPEGs carrying an APP1 segment. When APP1 claims Exif
// ("Exif\0\0"), the Exif specification requires a TIFF header after the
// identifier: a byte order ("II" or "MM"), the magic number 42 in that
// order, and an offset to the first IFD that lies inside the segment.
// A malformed TIFF header names metadata no Exif reader can parse.
const segment = (marker: number, payload: number[]): number[] => [
  0xff,
  marker,
  (payload.length + 2) >> 8,
  (payload.length + 2) & 0xff,
  ...payload,
];
const ascii = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));
const jpeg = (app1: number[] | null): Uint8Array =>
  new Uint8Array([
    0xff,
    0xd8,
    ...(app1 === null ? [] : segment(0xe1, app1)),
    ...segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    0x7f,
    0xff,
    0xd9,
  ]);
const exif = (tiff: number[]): number[] => [...ascii("Exif"), 0, 0, ...tiff];

describe('scanner JPEG Exif TIFF header (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when an Exif APP1 carries a readable TIFF header", () => {
    expect(wellFormedImage("a.jpg", jpeg(exif([0x49, 0x49, 42, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(exif([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(ascii("http://ns.adobe.com/xap/1.0/")))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(null))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(exif([0x5a, 0x5a, 42, 0, 8, 0, 0, 0, 0, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(exif([0x49, 0x49, 43, 0, 8, 0, 0, 0, 0, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(exif([0x49, 0x49, 42, 0, 4, 0, 0, 0, 0, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(exif([0x4d, 0x4d, 0, 42, 0, 0, 0, 100, 0, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(exif([0x49, 0x49, 42, 0])))).toBeNull();
  });
});
