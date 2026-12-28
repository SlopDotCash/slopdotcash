// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (ltshLength: number, version: number, glyphs: number): Uint8Array => {
  const bytes = new Uint8Array(100 + ltshLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "LTSH");
  view.setUint32(36, 100);
  view.setUint32(40, ltshLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (ltshLength >= 2) view.setUint16(100, version);
  if (ltshLength >= 4) view.setUint16(102, glyphs);
  return bytes;
};

describe('scanner sfnt LTSH table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its LTSH table is version 0 with room for every glyph threshold byte", () => {
    expect(wellFormedImage("a.ttf", font(4, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(5, 0, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(6, 0, 3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(3, 0, 0))).toBeNull();
  });
});
