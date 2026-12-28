// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a COLR table at 56 whose
// declared length and header fields are given. The COLR header is 14 bytes:
// version, numBaseGlyphRecords, baseGlyphRecordsOffset, layerRecordsOffset,
// numLayerRecords; a base glyph record is 6 bytes and a layer record 4.
const font = (colrLength: number, numBase = 0, baseOffset = 14, numLayer = 0, layerOffset = 14, version = 0): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(colrLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "COLR");
  view.setUint32(36, 56);
  view.setUint32(40, colrLength);
  if (colrLength >= 14) {
    view.setUint16(56, version);
    view.setUint16(56 + 2, numBase);
    view.setUint32(56 + 4, baseOffset);
    view.setUint32(56 + 8, layerOffset);
    view.setUint16(56 + 12, numLayer);
  }
  return bytes;
};

describe('scanner sfnt COLR records (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its COLR base and layer records fit the table", () => {
    expect(wellFormedImage("a.ttf", font(14))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(24, 1, 14, 1, 20))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 1, 14))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(13))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 2, 14))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 0, 14, 2, 20))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 1, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0))).toBeNull();
    // Version 1 has a 34-byte header; unknown versions are rejected.
    expect(wellFormedImage("a.ttf", font(34, 0, 14, 0, 14, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 0, 14, 0, 14, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(34, 0, 14, 0, 14, 2))).toBeNull();
  });
});
