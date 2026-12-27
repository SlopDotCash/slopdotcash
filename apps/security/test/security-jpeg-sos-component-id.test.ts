// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const segment = (marker: number, payload: number[]): number[] => [
  0xff,
  marker,
  (payload.length + 2) >> 8,
  (payload.length + 2) & 0xff,
  ...payload,
];
// Frame: 8-bit precision, 1x1, components with the given ids (1x1 sampling, quant table 0).
// Scan: the given component ids with table selectors 0, then Ss=0, Se=63, Ah/Al=0.
const jpeg = (frame: number[], scan: number[]): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    ...segment(0xc0, [8, 0, 1, 0, 1, frame.length, ...frame.flatMap((id) => [id, 0x11, 0])]),
    ...segment(0xda, [scan.length, ...scan.flatMap((id) => [id, 0]), 0, 63, 0]),
    0x2a, 0xff, 0xd9,
  ]);

describe('scanner JPEG SOS component ids (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its scan names distinct components from its frame", () => {
    expect(wellFormedImage("a.jpg", jpeg([1], [1]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([1, 2, 3], [1, 2, 3]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([1, 2, 3], [2]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([1], [2]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([1, 2, 3], [1, 9]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([1, 2], [1, 1]))).toBeNull();
  });
});
