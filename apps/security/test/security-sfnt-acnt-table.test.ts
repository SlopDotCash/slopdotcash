// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (acntLength: number, version: number, first: number, last: number, description: number, extension: number, secondary: number): Uint8Array => {
  const bytes = new Uint8Array(100 + acntLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "acnt");
  view.setUint32(36, 100);
  view.setUint32(40, acntLength);
  if (acntLength >= 4) view.setUint32(100, version);
  if (acntLength >= 6) view.setUint16(104, first);
  if (acntLength >= 8) view.setUint16(106, last);
  if (acntLength >= 12) view.setUint32(108, description);
  if (acntLength >= 16) view.setUint32(112, extension);
  if (acntLength >= 20) view.setUint32(116, secondary);
  return bytes;
};

describe('scanner sfnt acnt table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its acnt table is version 1.0 with room for its descriptions", () => {
    expect(wellFormedImage("a.ttf", font(24, 0x00010000, 10, 10, 20, 0, 24))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(28, 0x00010000, 10, 11, 20, 28, 28))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(24, 0x00020000, 10, 10, 20, 0, 24))).toBeNull();
    expect(wellFormedImage("a.ttf", font(19, 0x00010000, 10, 10, 20, 0, 19))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 0x00010000, 11, 10, 20, 0, 24))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 0x00010000, 10, 10, 19, 0, 24))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 0x00010000, 10, 10, 21, 0, 24))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 0x00010000, 10, 10, 20, 25, 24))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 0x00010000, 10, 10, 20, 0, 25))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00010000, 10, 10, 20, 0, 0))).toBeNull();
  });
});
