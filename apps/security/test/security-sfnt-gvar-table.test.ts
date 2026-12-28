// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a gvar table at 56 whose
// declared length and header fields are given. The gvar header is 20 bytes
// (axisCount, sharedTupleCount, sharedTuplesOffset, glyphCount, flags,
// glyphVariationDataArrayOffset), followed by glyphCount + 1 glyph offsets
// (uint16 each, or uint32 when flags bit 0 is set) and the shared tuples
// (sharedTupleCount * axisCount int16 coordinates at sharedTuplesOffset).
const font = (gvarLength: number, glyphCount = 1, flags = 0, dataOffset = gvarLength, axisCount = 1, sharedCount = 0, sharedOffset = 0, version = 1): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(gvarLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "gvar");
  view.setUint32(36, 56);
  view.setUint32(40, gvarLength);
  if (gvarLength >= 20) {
    view.setUint16(56, version);
    view.setUint16(56 + 4, axisCount);
    view.setUint16(56 + 6, sharedCount);
    view.setUint32(56 + 8, sharedOffset);
    view.setUint16(56 + 12, glyphCount);
    view.setUint16(56 + 14, flags);
    view.setUint32(56 + 16, dataOffset);
  }
  return bytes;
};

describe('scanner sfnt gvar table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its gvar glyph offsets and shared tuples fit the table", () => {
    expect(wellFormedImage("a.ttf", font(24))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 2, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(28, 1, 0, 28, 2, 1, 24))).toBe("sfnt");
    // With no shared tuples nothing is read at sharedTuplesOffset, so a
    // garbage offset beyond the table does not fail the check.
    expect(wellFormedImage("a.ttf", font(24, 1, 0, 24, 1, 0, 1000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(22))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, 2, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 1, 0, 100))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 1, 0, 24, 2, 1, 24))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 1, 0, 24, 1, 0, 0, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 1, 0, 24, 1, 0, 0, 0))).toBeNull();
  });
});
