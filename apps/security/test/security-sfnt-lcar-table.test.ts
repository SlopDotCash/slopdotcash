// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (lcarLength: number, version: number, format: number, lookupFormat: number, nUnits = 0, unitSize = 0): Uint8Array => {
  const bytes = new Uint8Array(100 + lcarLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "lcar");
  view.setUint32(36, 100);
  view.setUint32(40, lcarLength);
  if (lcarLength >= 4) view.setUint32(100, version);
  if (lcarLength >= 6) view.setUint16(104, format);
  if (lcarLength >= 8) view.setUint16(106, lookupFormat);
  if (lcarLength >= 10) view.setUint16(108, nUnits);
  if (lcarLength >= 12) view.setUint16(110, unitSize);
  return bytes;
};

describe('scanner sfnt lcar table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its lcar table is version 1.0 format 0 or 1 with a lookup table", () => {
    expect(wellFormedImage("a.ttf", font(12, 0x00010000, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0x00010000, 0, 0, 2, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(18, 0x00010000, 1, 6))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(14, 0x00010000, 0, 0, 2, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0x00010000, 1, 6))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00020000, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 0, 12))).toBeNull();
    expect(wellFormedImage("a.ttf", font(6, 0x00010000, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00010000, 0, 0))).toBeNull();
  });
});
