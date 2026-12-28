// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (glyphs: number, metrics: number, hmtxLength: number): Uint8Array => {
  const bytes = new Uint8Array(176 + hmtxLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 4);
  tag(12, "head");
  view.setUint32(20, 76);
  view.setUint32(24, 54);
  tag(28, "hhea");
  view.setUint32(36, 132);
  view.setUint32(40, 36);
  view.setUint16(132 + 34, metrics);
  tag(44, "maxp");
  view.setUint32(52, 168);
  view.setUint32(56, 6);
  view.setUint16(168 + 4, glyphs);
  tag(60, "hmtx");
  view.setUint32(68, 176);
  view.setUint32(72, hmtxLength);
  return bytes;
};

describe('scanner sfnt hmtx table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its hmtx table holds every horizontal metric hhea and maxp declare", () => {
    expect(wellFormedImage("a.ttf", font(4, 4, 16))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4, 2, 12))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4, 1, 10))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4, 4, 15))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 2, 11))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 5, 20))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0, 8))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 1, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 4, 0))).toBeNull();
  });
});
