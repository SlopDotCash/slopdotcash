// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (gdefLength: number, major: number, minor: number): Uint8Array => {
  const bytes = new Uint8Array(100 + gdefLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "GDEF");
  view.setUint32(36, 100);
  view.setUint32(40, gdefLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (gdefLength >= 2) view.setUint16(100, major);
  if (gdefLength >= 4) view.setUint16(102, minor);
  return bytes;
};

describe('scanner sfnt GDEF table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its GDEF table names a defined version at that version's full header length", () => {
    expect(wellFormedImage("a.ttf", font(12, 1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(14, 1, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(18, 1, 3))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(14, 1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(18, 2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 1, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(17, 1, 3))).toBeNull();
  });
});
