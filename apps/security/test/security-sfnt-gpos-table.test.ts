// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (major: number, minor: number, length: number): Uint8Array => {
  const bytes = new Uint8Array(100 + length);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "GPOS");
  view.setUint32(36, 100);
  view.setUint32(40, length);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (length >= 2) view.setUint16(100, major);
  if (length >= 4) view.setUint16(102, minor);
  return bytes;
};

describe('scanner sfnt GPOS table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its GPOS table names a defined version at full header length", () => {
    expect(wellFormedImage("a.ttf", font(1, 0, 10))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(1, 1, 14))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(1, 2, 14))).toBeNull();
    expect(wellFormedImage("a.ttf", font(2, 0, 14))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0, 10))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 10, 10))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 11, 14))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 0, 9))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 1, 13))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 1, 10))).toBeNull();
  });
});
