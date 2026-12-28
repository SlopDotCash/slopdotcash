// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (gsubLength: number, major: number, minor: number): Uint8Array => {
  const bytes = new Uint8Array(100 + gsubLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "GSUB");
  view.setUint32(36, 100);
  view.setUint32(40, gsubLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (gsubLength >= 2) view.setUint16(100, major);
  if (gsubLength >= 4) view.setUint16(102, minor);
  return bytes;
};

describe('scanner sfnt GSUB table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its GSUB table names a defined version at that version's full header length", () => {
    expect(wellFormedImage("a.ttf", font(10, 1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(14, 1, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(14, 1, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(14, 2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(9, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(10, 1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(13, 1, 1))).toBeNull();
  });
});
