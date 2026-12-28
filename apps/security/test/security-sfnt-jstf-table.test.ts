// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (jstfLength: number, major: number, minor: number): Uint8Array => {
  const bytes = new Uint8Array(100 + jstfLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "JSTF");
  view.setUint32(36, 100);
  view.setUint32(40, jstfLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (jstfLength >= 2) view.setUint16(100, major);
  if (jstfLength >= 4) view.setUint16(102, minor);
  return bytes;
};

describe('scanner sfnt JSTF table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its JSTF table names the defined 1.0 version at full header length", () => {
    expect(wellFormedImage("a.ttf", font(6, 1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(6, 1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(6, 2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(6, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(5, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(2, 1, 0))).toBeNull();
  });
});
