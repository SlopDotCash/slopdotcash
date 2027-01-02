// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JPEG APP0 segment claiming JFIF must carry the "JFIF\0" identifier,
// version 1.0-1.2, a density unit of 0, 1 or 2, non-zero X/Y densities,
// and a length of exactly 16 + 3 * thumbnail width * thumbnail height.
const segment = (marker: number, data: ReadonlyArray<number>): number[] => [
  0xff,
  marker,
  ((data.length + 2) >> 8) & 0xff,
  (data.length + 2) & 0xff,
  ...data,
];
const jfif = (overrides: Record<number, number> = {}, thumbnail: ReadonlyArray<number> = []): number[] => {
  const data = [0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 1, 0, 72, 0, 72, 0, 0, ...thumbnail];
  for (const [index, value] of Object.entries(overrides)) data[Number(index)] = value;
  return segment(0xe0, data);
};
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

describe('scanner JPEG JFIF APP0 (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its JFIF APP0 segment is well formed", () => {
    expect(wellFormedImage("a.jpg", jpeg(null))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(jfif()))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(jfif({ 12: 1, 13: 1 }, [9, 9, 9])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(jfif({ 7: 0 })))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(segment(0xe0, [1, 2, 3, 4, 5, 6])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(jfif({ 4: 0x58 })))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0x58, 0, 1, 2])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(segment(0xe0, [0x4a, 0x46, 0x49, 0x46])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(jfif({ 5: 2 })))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(jfif({ 6: 3 })))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(jfif({ 7: 3 })))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(jfif({ 8: 0, 9: 0 })))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(jfif({ 10: 0, 11: 0 })))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(jfif({ 12: 1, 13: 1 })))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(jfif({}, [9, 9, 9])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 2])))).toBeNull();
  });
});
