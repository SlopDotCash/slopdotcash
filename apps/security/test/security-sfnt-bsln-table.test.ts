// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (bslnLength: number, version: number, format: number): Uint8Array => {
  const bytes = new Uint8Array(100 + bslnLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "bsln");
  view.setUint32(36, 100);
  view.setUint32(40, bslnLength);
  if (bslnLength >= 4) view.setUint32(100, version);
  if (bslnLength >= 6) view.setUint16(104, format);
  return bytes;
};

describe('scanner sfnt bsln table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its bsln table is version 1.0 with a known format and room for its 32 baseline values", () => {
    expect(wellFormedImage("a.ttf", font(72, 0x00010000, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(74, 0x00010000, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(72, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(72, 0x00020000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(72, 0x00010000, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(71, 0x00010000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(73, 0x00010000, 3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00010000, 0))).toBeNull();
  });
});
