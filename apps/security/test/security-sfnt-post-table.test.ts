// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a post table at 56 whose
// declared length, format, and glyph count are given. The post header is
// 32 bytes (format Fixed first); format 2.0 then carries a uint16 numGlyphs
// and one uint16 glyphNameIndex per glyph, and format 2.5 a uint16
// numGlyphs and one int8 offset per glyph.
const font = (postLength: number, format = 0x00020000, numGlyphs = 0): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(postLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "post");
  view.setUint32(36, 56);
  view.setUint32(40, postLength);
  if (postLength >= 4) view.setUint32(56, format);
  if (postLength >= 34) view.setUint16(56 + 32, numGlyphs);
  return bytes;
};

describe('scanner sfnt post table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its post format 2.0/2.5 glyph array fits the table", () => {
    expect(wellFormedImage("a.ttf", font(32, 0x00030000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(38, 0x00020000, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(36, 0x00028000, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(34, 0x00020000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 0x00020000, 3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(35, 0x00028000, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, 0x00010000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 0x00040000))).toBeNull();
  });
});
