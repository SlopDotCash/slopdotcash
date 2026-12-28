// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a GDEF table at 56. The
// GDEF header is major/minor version 1.0 (12 bytes), 1.2 (14 bytes, adding
// the mark glyph sets offset), or 1.3 (18 bytes, adding the Offset32 item
// variation store). Its Offset16 fields name the glyph class definition,
// attachment list, ligature caret list, and mark attachment class definition
// subtables. A subtable offset may be NULL (0); any other offset names a
// subtable inside the GDEF table, after its header.
const font = (gdefLength: number, minor = 0, offsets: readonly number[] = [], store = 0): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(gdefLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "GDEF");
  view.setUint32(36, 56);
  view.setUint32(40, gdefLength);
  if (gdefLength >= 2) view.setUint16(56, 1);
  if (gdefLength >= 4) view.setUint16(58, minor);
  offsets.forEach((offset, index) => {
    if (gdefLength >= 6 + 2 * index) view.setUint16(60 + 2 * index, offset);
  });
  if (gdefLength >= 18) view.setUint32(70, store);
  return bytes;
};

describe('scanner sfnt GDEF subtable offsets (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every GDEF subtable offset is NULL or lands inside the table", () => {
    expect(wellFormedImage("a.ttf", font(12))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0, [12]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 2, [14, 0, 16, 0, 18]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(24, 3, [18, 0, 0, 0, 20], 22))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0, [16]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [12, 4096]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [12, 0, 4]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [12, 0, 0, 10]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 2, [14, 0, 0, 0, 999]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 3, [18], 24))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 3, [18], 8))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(14, 3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8))).toBeNull();
    // A nonzero offset on the last byte leaves no room for the subtable's
    // uint16 format/count, including the 1.3 item variation store.
    expect(wellFormedImage("a.ttf", font(13, 0, [12]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [15]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 3, [18], 23))).toBeNull();
    expect(wellFormedImage("a.ttf", font(14, 0, [12]))).toBe("sfnt");
  });
});
