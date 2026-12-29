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
// Main XMP packet APP1, an Exif APP1, and an extended-XMP APP1 are distinct segments.
const xmp = segment(0xe1, [...text("http://ns.adobe.com/xap/1.0/\0"), ...text("<x:xmpmeta/>")]);
const exif = segment(0xe1, [...text("Exif\0\0"), 0x49, 0x49, 0x2a, 0]);
const xmpExtension = segment(0xe1, [...text("http://ns.adobe.com/xmp/extension/\0"), ...text("guid")]);
const comment = segment(0xfe, text("note"));
const sof = segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const sos = segment(0xda, [1, 1, 0, 0, 63, 0]);
const jpeg = (before: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...before.flatMap((part) => [...part]), ...sof, ...sos, 0x00, 0x11, 0x22, 0xff, 0xd9]);

describe('scanner JPEG duplicate XMP APP1 (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when it carries at most one main XMP APP1 segment", () => {
    expect(wellFormedImage("a.jpg", jpeg([]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([xmp]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([xmp, exif]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([xmp, xmpExtension]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([xmp, xmp]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([xmp, comment, xmp]))).toBeNull();
  });
});
