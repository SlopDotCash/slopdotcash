// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (eblcLength: number, version: number, numSizes: number): Uint8Array => {
  const bytes = new Uint8Array(100 + eblcLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "EBLC");
  view.setUint32(36, 100);
  view.setUint32(40, eblcLength);
  if (eblcLength >= 4) view.setUint32(100, version);
  if (eblcLength >= 8) view.setUint32(104, numSizes);
  return bytes;
};

describe('scanner sfnt EBLC table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its EBLC table is the version 2.0 header plus 48-byte bitmap size records it declares", () => {
    expect(wellFormedImage("a.ttf", font(8, 0x00020000, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(56, 0x00020000, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(104, 0x00020000, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(56, 0x00010000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(56, 0x00030000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(55, 0x00020000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(57, 0x00020000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00020000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0x00020000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00020000, 0))).toBeNull();
  });
});
