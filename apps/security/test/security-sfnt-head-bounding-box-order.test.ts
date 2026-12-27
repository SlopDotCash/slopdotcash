// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The sfnt `head` table carries the font bounding box as int16 xMin, yMin,
// xMax, yMax (head+36..43): the minimum of each axis may not exceed its
// maximum, or the box is empty by construction and no glyph can lie in it.
const font = (xMin: number, yMin: number, xMax: number, yMax: number, headLength = 54): Uint8Array => {
  const bytes = new Uint8Array(Math.max(72, Math.ceil((28 + headLength) / 4) * 4));
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000); // sfntVersion
  view.setUint16(4, 1); // numTables
  bytes.set([0x68, 0x65, 0x61, 0x64], 12); // "head"
  view.setUint32(20, 28); // head offset
  view.setUint32(24, headLength); // head length
  view.setInt16(28 + 36, xMin);
  view.setInt16(28 + 38, yMin);
  view.setInt16(28 + 40, xMax);
  view.setInt16(28 + 42, yMax);
  return bytes;
};

describe('scanner sfnt head bounding box (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its head bounding box is ordered", () => {
    expect(wellFormedImage("a.ttf", font(-100, -200, 1000, 800))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0, 0, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(-32768, -32768, 32767, 32767))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(1000, -200, -100, 800))).toBeNull();
    expect(wellFormedImage("a.ttf", font(-100, 800, 1000, -200))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 1, 0, 0))).toBeNull();
    // A head table too short to contain the box (head+36..43) cannot skip the
    // check by declaring a truncated length: below 44 bytes it is rejected
    // outright, ordered or not; exactly 44 still carries the full box.
    expect(wellFormedImage("a.ttf", font(-100, -200, 1000, 800, 44))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(1000, -200, -100, 800, 43))).toBeNull();
    expect(wellFormedImage("a.ttf", font(-100, -200, 1000, 800, 43))).toBeNull();
    expect(wellFormedImage("a.ttf", font(-100, -200, 1000, 800, 12))).toBeNull();
  });
});
