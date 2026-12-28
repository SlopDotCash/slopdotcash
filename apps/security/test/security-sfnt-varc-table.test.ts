// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (major: number, minor: number, varcLength: number): Uint8Array => {
  const bytes = new Uint8Array(100 + varcLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "VARC");
  view.setUint32(36, 100);
  view.setUint32(40, varcLength);
  if (varcLength >= 2) view.setUint16(100, major);
  if (varcLength >= 4) view.setUint16(102, minor);
  return bytes;
};

describe('scanner sfnt VARC table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its VARC table carries the version 1.0 header", () => {
    expect(wellFormedImage("a.ttf", font(1, 0, 24))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(1, 0, 40))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0, 0, 24))).toBeNull();
    expect(wellFormedImage("a.ttf", font(2, 0, 24))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 1, 24))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 0, 23))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 0, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 0, 0))).toBeNull();
  });
});
