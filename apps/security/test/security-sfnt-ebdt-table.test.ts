// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (ebdtLength: number, version: number): Uint8Array => {
  const bytes = new Uint8Array(100 + ebdtLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "EBDT");
  view.setUint32(36, 100);
  view.setUint32(40, ebdtLength);
  if (ebdtLength >= 4) view.setUint32(100, version);
  return bytes;
};

describe('scanner sfnt EBDT table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its EBDT table carries the version 2.0 header", () => {
    expect(wellFormedImage("a.ttf", font(4, 0x00020000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0x00020000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4, 0x00030000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0x00000000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0x00020001))).toBeNull();
    expect(wellFormedImage("a.ttf", font(3, 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00020000))).toBeNull();
  });
});
