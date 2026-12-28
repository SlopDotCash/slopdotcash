// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a GPOS table at 56. The
// GPOS header is major/minor version 1.0 (10 bytes) or 1.1 (14 bytes, adding
// an Offset32 feature-variations offset that may be NULL); its Offset16
// fields name the script, feature, and lookup list subtables. Each list
// opens with a uint16 count, so a list offset names at least 2 bytes inside
// the GPOS table, after its header.
const font = (gposLength: number, minor = 0, lists: readonly number[] = [], variations = 0): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(gposLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "GPOS");
  view.setUint32(36, 56);
  view.setUint32(40, gposLength);
  if (gposLength >= 2) view.setUint16(56, 1);
  if (gposLength >= 4) view.setUint16(58, minor);
  lists.forEach((offset, index) => {
    if (gposLength >= 6 + 2 * index) view.setUint16(60 + 2 * index, offset);
  });
  if (gposLength >= 14) view.setUint32(66, variations);
  return bytes;
};

describe('scanner sfnt GPOS subtable offsets (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every GPOS list offset lands inside the table", () => {
    expect(wellFormedImage("a.ttf", font(16, 0, [10, 12, 14]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 1, [14, 16, 18]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(22, 1, [14, 16, 18], 20))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0, [16, 12, 14]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [10, 4096, 14]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [10, 12, 4]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [0, 12, 14]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [10, 12, 15]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(22, 1, [14, 16, 18], 22))).toBeNull();
    expect(wellFormedImage("a.ttf", font(22, 1, [14, 16, 18], 8))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 2, [10, 12, 14]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(10, 1, [10, 10, 10]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8))).toBeNull();
  });
});
