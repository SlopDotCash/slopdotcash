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
// DHT payload: one DC table 0, 16 code-length counts, then that many symbols.
// Frame: 8-bit precision, 1x1, one component; scan: Ns=1, Ss=0, Se=63.
const jpeg = (counts: number[]): Uint8Array => {
  const full = [...counts, ...Array.from({ length: 16 - counts.length }, () => 0)];
  const symbols = full.reduce((sum, count) => sum + count, 0);
  return new Uint8Array([
    0xff, 0xd8,
    ...segment(0xc4, [0x00, ...full, ...Array.from({ length: symbols }, (_, index) => index)]),
    ...segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0x00, 0, 63, 0]),
    0x2a, 0xff, 0xd9,
  ]);
};

describe('scanner JPEG DHT code lengths (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its Huffman counts describe a real prefix code", () => {
    expect(wellFormedImage("a.jpg", jpeg([0, 1, 5, 1, 1, 1, 1, 1, 1]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([1]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([0, 1, 2]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([3]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([1, 3]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0, 3, 3]))).toBeNull();
  });
});
