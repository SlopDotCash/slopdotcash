// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (trakLength: number, version: number): Uint8Array => {
  const bytes = new Uint8Array(100 + trakLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "trak");
  view.setUint32(36, 100);
  view.setUint32(40, trakLength);
  if (trakLength >= 4) view.setUint32(100, version);
  return bytes;
};

describe('scanner sfnt trak table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its trak table carries the version 1.0 header", () => {
    expect(wellFormedImage("a.ttf", font(4, 0x00010000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0x00010000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4, 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0x00000000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0x00010001))).toBeNull();
    expect(wellFormedImage("a.ttf", font(3, 0x00010000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00010000))).toBeNull();
  });
});
