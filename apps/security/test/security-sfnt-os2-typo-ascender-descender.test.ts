// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (ascender: number, descender: number, os2Length = 96): Uint8Array => {
  const bytes = new Uint8Array(56 + os2Length);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "OS/2");
  view.setUint32(36, 56);
  view.setUint32(40, os2Length);
  view.setUint16(56, 4);
  if (os2Length >= 70) view.setInt16(56 + 68, ascender);
  if (os2Length >= 72) view.setInt16(56 + 70, descender);
  return bytes;
};

describe('scanner sfnt OS/2 typographic ascender/descender (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its OS/2 typographic ascender exceeds its descender", () => {
    expect(wellFormedImage("a.ttf", font(800, -200))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0, -1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0, 0, 68))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(-200, 800))).toBeNull();
    expect(wellFormedImage("a.ttf", font(500, 500))).toBeNull();
    expect(wellFormedImage("a.ttf", font(-1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(800, -200, 72))).toBeNull();
  });
});
