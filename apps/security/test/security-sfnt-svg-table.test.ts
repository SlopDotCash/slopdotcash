// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (svgLength: number, version: number, reserved: number): Uint8Array => {
  const bytes = new Uint8Array(100 + svgLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "SVG ");
  view.setUint32(36, 100);
  view.setUint32(40, svgLength);
  if (svgLength >= 2) view.setUint16(100, version);
  if (svgLength >= 10) view.setUint32(106, reserved);
  return bytes;
};

describe('scanner sfnt SVG table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its SVG table carries the version 0 header and zero reserved field", () => {
    expect(wellFormedImage("a.ttf", font(10, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(10, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(10, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(9, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0, 0))).toBeNull();
  });
});
