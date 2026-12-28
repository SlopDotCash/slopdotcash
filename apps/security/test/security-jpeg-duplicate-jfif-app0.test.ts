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
// JFIF APP0: identifier, version 1.1, density unit 0, 1x1 density, no thumbnail.
const jfif = segment(0xe0, [...text("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
// JFXX extension APP0 and an unrelated APP0 are not a second JFIF header.
const jfxx = segment(0xe0, [...text("JFXX\0"), 0x10, 0, 0]);
const otherApp0 = segment(0xe0, text("OTHER"));
const comment = segment(0xfe, text("note"));
const sof = segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const sos = segment(0xda, [1, 1, 0, 0, 63, 0]);
const jpeg = (before: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...before.flatMap((part) => [...part]), ...sof, ...sos, 0x00, 0x11, 0x22, 0xff, 0xd9]);

describe('scanner JPEG duplicate JFIF APP0 (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when it carries at most one JFIF APP0 segment", () => {
    expect(wellFormedImage("a.jpg", jpeg([]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([jfif]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([jfif, jfxx]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([jfif, otherApp0]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([jfif, jfif]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([jfif, comment, jfif]))).toBeNull();
  });
});
