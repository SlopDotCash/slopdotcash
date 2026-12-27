// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function segment(marker: number, payload: ReadonlyArray<number>): number[] {
  const length = payload.length + 2;
  return [0xff, marker, (length >> 8) & 0xff, length & 0xff, ...payload];
}

// Each start-of-frame component specification is Ci(1) Hi|Vi(1) Tqi(1):
// the horizontal and vertical sampling factors are each 1-4, and the
// quantization-table selector names one of the four tables, 0-3.
function jpeg(specs: ReadonlyArray<ReadonlyArray<number>>): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8,
    ...segment(0xc0, [8, 0, 1, 0, 1, specs.length, ...specs.flat()]),
    ...segment(0xda, [1, 1, 0x00, 0, 63, 0]),
    0x7f,
    0xff,
    0xd9,
  ]);
}

describe("jpeg start-of-frame component specifications", () => {
  it("accepts sampling factors and quantization selectors in range", () => {
    expect(wellFormedImage("a.jpg", jpeg([[1, 0x11, 0]]))).toBe("jpeg");
    expect(
      wellFormedImage(
        "a.jpg",
        jpeg([
          [1, 0x22, 0],
          [2, 0x11, 1],
          [3, 0x11, 2],
        ]),
      ),
    ).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([[1, 0x41, 3]]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([[1, 0x14, 3]]))).toBe("jpeg");
  });

  it("rejects sampling factors or quantization selectors out of range", () => {
    expect(wellFormedImage("a.jpg", jpeg([[1, 0x01, 0]]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([[1, 0x51, 0]]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([[1, 0x10, 0]]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([[1, 0x15, 0]]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([[1, 0x11, 4]]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([[1, 0x11, 255]]))).toBeNull();
    expect(
      wellFormedImage(
        "a.jpg",
        jpeg([
          [1, 0x22, 0],
          [2, 0xf1, 1],
        ]),
      ),
    ).toBeNull();
  });
});
