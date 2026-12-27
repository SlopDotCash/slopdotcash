// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const sfnt = (indexToLocFormat: number, glyphDataFormat: number): Uint8Array => {
  const bytes = new Uint8Array(12 + 16 + 56);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 1);
  bytes.set(new TextEncoder().encode("head"), 12);
  view.setUint32(12 + 8, 28);
  view.setUint32(12 + 12, 54);
  view.setInt16(28 + 50, indexToLocFormat);
  view.setInt16(28 + 52, glyphDataFormat);
  return bytes;
};

describe('scanner sfnt head format fields (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its head table names a real loca and glyph format", () => {
    expect(wellFormedImage("a.ttf", sfnt(0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(-1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(1, -1))).toBeNull();
  });
});
