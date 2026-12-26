// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JPEG DQT segment (marker 0xDB) holds one or more quantization tables.
// Each table starts with a Pq/Tq byte whose precision Pq is 0 (64 one-byte
// values) or 1 (64 two-byte values), so the tables must exactly fill the
// segment: no empty segment, truncation, extra byte, or other precision.
const segment = (marker: number, data: ReadonlyArray<number>): number[] => [
  0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data,
];
const table = (precision: number, values: number, id = 0): number[] => [
  (precision << 4) | id, ...Array.from({ length: values }, () => 1),
];
const jpeg = (dqt: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    ...segment(0xdb, dqt),
    ...segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    0x00, 0xff, 0xd9,
  ]);

describe('scanner JPEG DQT length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its DQT tables exactly fill the segment", () => {
    expect(wellFormedImage("a.jpg", jpeg(table(0, 64)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(table(1, 128)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([...table(0, 64, 0), ...table(0, 64, 1)]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([...table(0, 64, 0), ...table(1, 128, 1)]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0, 63)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0, 65)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(2, 64)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(1, 127)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([...table(0, 64, 0), 0x01, 1, 1]))).toBeNull();
  });
});
