// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (colrLength: number, version: number): Uint8Array => {
  const bytes = new Uint8Array(100 + colrLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "COLR");
  view.setUint32(36, 100);
  view.setUint32(40, colrLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (colrLength >= 2) view.setUint16(100, version);
  return bytes;
};

describe('scanner sfnt COLR table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its COLR table names a defined version 0 or 1 at full header length", () => {
    expect(wellFormedImage("a.ttf", font(14, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(34, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(34, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(34, 3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(33, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(14, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(13, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(2, 0))).toBeNull();
  });
});
