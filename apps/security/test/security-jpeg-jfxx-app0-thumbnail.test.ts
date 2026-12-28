// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JFXX APP0 segment carries a JFIF extension thumbnail: format 0x10 is a
// whole JPEG stream, 0x11 is width/height, a 768-byte palette and one byte
// per pixel, and 0x13 is width/height and three RGB bytes per pixel. The
// segment length must match the form it declares.
const segment = (marker: number, data: ReadonlyArray<number>): number[] => [
  0xff,
  marker,
  ((data.length + 2) >> 8) & 0xff,
  (data.length + 2) & 0xff,
  ...data,
];
const jfxx = (format: number, rest: ReadonlyArray<number> = []): number[] =>
  segment(0xe0, [0x4a, 0x46, 0x58, 0x58, 0, format, ...rest]);
const jpeg = (app0: ReadonlyArray<number> | null): Uint8Array =>
  new Uint8Array([
    0xff,
    0xd8,
    ...(app0 ?? []),
    ...segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    0x2a,
    0xff,
    0xd9,
  ]);
const palette = new Array<number>(768).fill(0);

describe('scanner JPEG JFXX APP0 thumbnail (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its JFXX thumbnail matches its declared form", () => {
    expect(wellFormedImage("a.jpg", jpeg(null))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(jfxx(0x10, [0xff, 0xd8, 0x2a, 0xff, 0xd9])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(jfxx(0x11, [2, 1, ...palette, 3, 4])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(jfxx(0x13, [1, 2, 1, 2, 3, 4, 5, 6])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(segment(0xe0, [1, 2, 3, 4, 5, 6])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(jfxx(0x12, [1, 1, 1, 2, 3])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(segment(0xe0, [0x4a, 0x46, 0x58, 0x58, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(segment(0xe0, [0x4a, 0x46, 0x58, 0x58])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(segment(0xe0, [0x4a, 0x46, 0x58, 0x58, 0x58, 1, 2])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(jfxx(0x10, [0x2a, 0xff, 0xd9])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(jfxx(0x10, [0xff, 0xd8, 0x2a])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(jfxx(0x11, [2, 1, ...palette, 3])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(jfxx(0x11, [0, 1, ...palette])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(jfxx(0x13, [1, 2, 1, 2, 3])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(jfxx(0x13, [1, 0])))).toBeNull();
  });
});
