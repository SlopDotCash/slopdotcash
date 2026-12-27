// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function segment(marker: number, payload: ReadonlyArray<number>): number[] {
  const length = payload.length + 2;
  return [0xff, marker, (length >> 8) & 0xff, length & 0xff, ...payload];
}

// Each quantization table in a DQT segment starts with Pq|Tq: the precision
// Pq is 0 (8-bit values) or 1 (16-bit values), and the destination
// identifier Tq names one of the four tables, 0-3. The table then holds 64
// values of that precision.
function table(id: number, values: number): number[] {
  return [id, ...Array.from({ length: values }, () => 1)];
}

function jpeg(dqt: ReadonlyArray<number>): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8,
    ...segment(0xdb, dqt),
    ...segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0x00, 0, 63, 0]),
    0x7f,
    0xff,
    0xd9,
  ]);
}

describe("jpeg quantization table precision and identifier", () => {
  it("accepts 8-bit and 16-bit tables naming tables 0-3", () => {
    expect(wellFormedImage("a.jpg", jpeg(table(0x00, 64)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(table(0x03, 64)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(table(0x10, 128)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([...table(0x13, 128), ...table(0x01, 64)]))).toBe("jpeg");
  });

  it("rejects a precision other than 0 or 1", () => {
    expect(wellFormedImage("a.jpg", jpeg(table(0x20, 64)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0xf0, 64)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([...table(0x00, 64), ...table(0x30, 64)]))).toBeNull();
  });

  it("rejects a destination identifier above 3", () => {
    expect(wellFormedImage("a.jpg", jpeg(table(0x04, 64)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0x0f, 64)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0x14, 128)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([...table(0x00, 64), ...table(0x09, 64)]))).toBeNull();
  });

  it("rejects a table that does not fit inside the segment", () => {
    expect(wellFormedImage("a.jpg", jpeg([]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0x00]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0x00, 63)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0x10, 127)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([...table(0x00, 64), ...table(0x01, 10)]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([...table(0x00, 64), 0x00]))).toBeNull();
  });
});
