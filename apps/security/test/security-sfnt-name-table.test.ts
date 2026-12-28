// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (nameLength: number, format: number, count: number, stringOffset: number, langTagCount = 0): Uint8Array => {
  const bytes = new Uint8Array(100 + nameLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "name");
  view.setUint32(36, 100);
  view.setUint32(40, nameLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (nameLength >= 6) {
    view.setUint16(100, format);
    view.setUint16(102, count);
    view.setUint16(104, stringOffset);
    const langTagAt = 100 + 6 + 12 * count;
    if (langTagAt + 2 <= bytes.length) view.setUint16(langTagAt, langTagCount);
  }
  return bytes;
};

const duplicateName = (): Uint8Array => {
  const bytes = new Uint8Array(160);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 3);
  tag(12, "head");
  view.setUint32(20, 60);
  view.setUint32(24, 54);
  tag(28, "name");
  view.setUint32(36, 116);
  view.setUint32(40, 22);
  tag(44, "name");
  view.setUint32(52, 140);
  view.setUint32(56, 4);
  view.setUint16(116, 0);
  view.setUint16(118, 1);
  view.setUint16(120, 18);
  return bytes;
};

describe('scanner sfnt name table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its name table header fits its records and string storage", () => {
    expect(wellFormedImage("a.ttf", font(22, 0, 1, 18))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(22, 1, 1, 20))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(22, 1, 1, 18))).toBeNull();
    expect(wellFormedImage("a.ttf", font(26, 1, 1, 24, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(22, 1, 1, 20, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", duplicateName())).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(22, 2, 1, 18))).toBeNull();
    expect(wellFormedImage("a.ttf", font(22, 0, 2, 18))).toBeNull();
    expect(wellFormedImage("a.ttf", font(22, 0, 1, 30))).toBeNull();
  });
});
