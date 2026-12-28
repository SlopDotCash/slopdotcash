// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (version: number, glatLength: number): Uint8Array => {
  const bytes = new Uint8Array(100 + glatLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "Glat");
  view.setUint32(36, 100);
  view.setUint32(40, glatLength);
  if (glatLength >= 4) view.setUint32(100, version);
  return bytes;
};

describe('scanner sfnt Glat table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its Glat table carries a version 1.0, 2.0, or 3.0 header", () => {
    expect(wellFormedImage("a.ttf", font(0x00010000, 4))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x00020000, 16))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x00030000, 16))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x00040000, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00010001, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00020001, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00010000, 3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00010000, 0))).toBeNull();
  });
});
