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
// Exif APP1: "Exif\0\0" identifier then a little-endian TIFF header (II, 42, IFD at 8).
const exif = segment(0xe1, [...text("Exif\0\0"), 0x49, 0x49, 42, 0, 8, 0, 0, 0]);
// An XMP APP1 and an unrelated APP1 are not a second Exif header.
const xmp = segment(0xe1, text("http://ns.adobe.com/xap/1.0/\0<x/>"));
const otherApp1 = segment(0xe1, text("OTHER"));
const comment = segment(0xfe, text("note"));
const sof = segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const sos = segment(0xda, [1, 1, 0, 0, 63, 0]);
const jpeg = (before: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...before.flatMap((part) => [...part]), ...sof, ...sos, 0x00, 0x11, 0x22, 0xff, 0xd9]);

describe('scanner JPEG duplicate Exif APP1 (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when it carries at most one Exif APP1 segment", () => {
    expect(wellFormedImage("a.jpg", jpeg([]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([exif]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([exif, xmp]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([exif, otherApp1]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([exif, exif]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([exif, comment, exif]))).toBeNull();
  });
});
