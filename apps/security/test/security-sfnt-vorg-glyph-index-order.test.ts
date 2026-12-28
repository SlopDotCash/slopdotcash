// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (glyphs: number[], version = 0x00010000, declared = glyphs.length): Uint8Array => {
  const vorgLength = 8 + 4 * glyphs.length;
  const bytes = new Uint8Array(56 + vorgLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "VORG");
  view.setUint32(36, 56);
  view.setUint32(40, vorgLength);
  view.setUint32(56, version);
  view.setInt16(60, 880);
  view.setUint16(62, declared);
  glyphs.forEach((glyph, i) => {
    view.setUint16(64 + 4 * i, glyph);
    view.setInt16(66 + 4 * i, 900);
  });
  return bytes;
};

describe('scanner sfnt VORG glyph index order (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its VORG metric records name glyphs in strictly increasing order", () => {
    expect(wellFormedImage("a.ttf", font([]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([0]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([3, 17, 250]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([17, 3]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([3, 3]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([3, 17, 17]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([250, 17, 3]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([3], 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", font([3], 0x00010000, 2))).toBeNull();
  });
});
