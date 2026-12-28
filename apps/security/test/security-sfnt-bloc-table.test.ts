// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (blocLength: number, major: number, minor: number, numSizes: number): Uint8Array => {
  const bytes = new Uint8Array(100 + blocLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "bloc");
  view.setUint32(36, 100);
  view.setUint32(40, blocLength);
  if (blocLength >= 2) view.setUint16(100, major);
  if (blocLength >= 4) view.setUint16(102, minor);
  if (blocLength >= 8) view.setUint32(104, numSizes);
  return bytes;
};

describe('scanner sfnt bloc table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its bloc table is version 2.0 with room for its bitmap size tables", () => {
    expect(wellFormedImage("a.ttf", font(56, 2, 0, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(104, 2, 0, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(56, 1, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(56, 2, 1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(56, 2, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(55, 2, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(56, 2, 0, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 2, 0, 1))).toBeNull();
  });
});
