// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (ankrLength: number, version: number, flags: number, lookup: number, glyphData: number): Uint8Array => {
  const bytes = new Uint8Array(100 + ankrLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "ankr");
  view.setUint32(36, 100);
  view.setUint32(40, ankrLength);
  if (ankrLength >= 2) view.setUint16(100, version);
  if (ankrLength >= 4) view.setUint16(102, flags);
  if (ankrLength >= 8) view.setUint32(104, lookup);
  if (ankrLength >= 12) view.setUint32(108, glyphData);
  return bytes;
};

describe('scanner sfnt ankr table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its ankr table is version 0 with zero flags and in-table data offsets", () => {
    expect(wellFormedImage("a.ttf", font(20, 0, 0, 12, 16))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(13, 0, 0, 12, 12))).toBeNull();
    expect(wellFormedImage("a.ttf", font(17, 0, 0, 12, 13))).toBeNull();
    expect(wellFormedImage("a.ttf", font(18, 0, 0, 12, 14))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 1, 0, 12, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 0, 1, 12, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, 0, 0, 12, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 0, 0, 8, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 0, 0, 12, 20))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 0, 0, 99, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0, 0, 12, 16))).toBeNull();
  });
});
