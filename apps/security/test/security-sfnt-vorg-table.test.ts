// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (vorgLength: number, major: number, minor: number, metrics: number): Uint8Array => {
  const bytes = new Uint8Array(100 + vorgLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "VORG");
  view.setUint32(36, 100);
  view.setUint32(40, vorgLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (vorgLength >= 2) view.setUint16(100, major);
  if (vorgLength >= 4) view.setUint16(102, minor);
  if (vorgLength >= 8) view.setUint16(106, metrics);
  return bytes;
};

describe('scanner sfnt VORG table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its VORG table is version 1.0 with room for every metric record", () => {
    expect(wellFormedImage("a.ttf", font(8, 1, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, 1, 0, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, 0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 2, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 1, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 1, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, 1, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7, 1, 0, 0))).toBeNull();
  });

  it("validates every VORG entry when the directory repeats the tag", () => {
    const dup = (secondMajor: number): Uint8Array => {
      const bytes = new Uint8Array(148);
      const view = new DataView(bytes.buffer);
      const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
      view.setUint32(0, 0x00010000);
      view.setUint16(4, 3);
      tag(12, "head"); view.setUint32(20, 76); view.setUint32(24, 54);
      tag(28, "VORG"); view.setUint32(36, 132); view.setUint32(40, 8);
      tag(44, "VORG"); view.setUint32(52, 140); view.setUint32(56, 8);
      view.setUint32(76, 0x00010000); view.setUint32(88, 0x5f0f3cf5); view.setUint16(94, 1000);
      view.setUint16(132, 1);
      view.setUint16(140, secondMajor);
      return bytes;
    };
    expect(wellFormedImage("a.ttf", dup(1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", dup(2))).toBeNull();
  });
});
