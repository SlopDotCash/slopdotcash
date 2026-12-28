// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (vheaLength: number, version: number): Uint8Array => {
  const bytes = new Uint8Array(100 + vheaLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "vhea");
  view.setUint32(36, 100);
  view.setUint32(40, vheaLength);
  if (vheaLength >= 4) view.setUint32(100, version);
  return bytes;
};

describe('scanner sfnt vhea table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its vhea table is the fixed 36-byte version 1.0/1.1 table", () => {
    expect(wellFormedImage("a.ttf", font(36, 0x00010000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(36, 0x00011000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(36, 0x00000000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(35, 0x00010000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(37, 0x00010000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0x00010000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00010000))).toBeNull();
  });
});
