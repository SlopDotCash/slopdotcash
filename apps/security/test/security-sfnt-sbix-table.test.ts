// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (sbixLength: number, version: number, flags: number, strikes: number, strikeOffset = 12): Uint8Array => {
  const bytes = new Uint8Array(100 + sbixLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "sbix");
  view.setUint32(36, 100);
  view.setUint32(40, sbixLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (sbixLength >= 2) view.setUint16(100, version);
  if (sbixLength >= 4) view.setUint16(102, flags);
  if (sbixLength >= 8) view.setUint32(104, strikes);
  if (sbixLength >= 12 && strikes >= 1) view.setUint32(108, strikeOffset);
  return bytes;
};

describe('scanner sfnt sbix table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its sbix table is version 1 with reserved flag bits clear and room for every strike offset", () => {
    expect(wellFormedImage("a.ttf", font(8, 1, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 1, 1, 1, 12))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, 0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 2, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 1, 2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 1, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, 1, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7, 1, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 1, 1, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 1, 1, 1, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 1, 1, 1, 8))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 1, 1, 1, 13))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 1, 1, 1, 9999))).toBeNull();
  });

  it("refuses a directory that repeats the sbix tag", () => {
    const dup = (secondVersion: number): Uint8Array => {
      const bytes = new Uint8Array(148);
      const view = new DataView(bytes.buffer);
      const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
      view.setUint32(0, 0x00010000);
      view.setUint16(4, 3);
      tag(12, "head"); view.setUint32(20, 76); view.setUint32(24, 54);
      tag(28, "sbix"); view.setUint32(36, 132); view.setUint32(40, 8);
      tag(44, "sbix"); view.setUint32(52, 140); view.setUint32(56, 8);
      view.setUint32(76, 0x00010000); view.setUint32(88, 0x5f0f3cf5); view.setUint16(94, 1000);
      view.setUint16(132, 1);
      view.setUint16(140, secondVersion);
      return bytes;
    };
    expect(wellFormedImage("a.ttf", dup(1))).toBeNull();
    expect(wellFormedImage("a.ttf", dup(2))).toBeNull();
  });
});
