// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function segment(marker: number, payload: ReadonlyArray<number>): number[] {
  const length = payload.length + 2;
  return [0xff, marker, (length >> 8) & 0xff, length & 0xff, ...payload];
}

const app0 = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const sof = segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const sos = segment(0xda, [1, 1, 0x00, 0, 63, 0]);
const rst = (n: number): number[] => [0xff, 0xd0 + n];

function jpeg(parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array {
  return new Uint8Array([0xff, 0xd8, ...parts.flat(), 0xff, 0xd9]);
}

// RST0-RST7 restart markers only appear inside entropy-coded scan data, so
// one sitting between header segments is not a well-formed JPEG.
describe("jpeg restart markers outside scan data", () => {
  it("accepts restart markers inside scan data", () => {
    expect(wellFormedImage("a.jpg", jpeg([sof, sos, [0x7f]]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([sof, sos, [0x7f, ...rst(0), 0x7f, ...rst(1), 0x7f]]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([sof, sos, [0x7f, ...rst(7), 0x7f]]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([sof, sos, [0x7f], sos, [0x7f, ...rst(3), 0x7f]]))).toBe("jpeg");
  });

  it("rejects restart markers between header segments", () => {
    expect(wellFormedImage("a.jpg", jpeg([rst(0), sof, sos, [0x7f]]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([sof, rst(0), sos, [0x7f]]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([sof, rst(7), sos, [0x7f]]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([app0, rst(2), sof, sos, [0x7f]]))).toBeNull();
  });
});
