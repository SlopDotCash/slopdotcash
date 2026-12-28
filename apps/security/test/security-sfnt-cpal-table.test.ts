// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (cpalLength: number, version: number): Uint8Array => {
  const bytes = new Uint8Array(100 + cpalLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "CPAL");
  view.setUint32(36, 100);
  view.setUint32(40, cpalLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (cpalLength >= 2) view.setUint16(100, version);
  return bytes;
};

describe('scanner sfnt CPAL table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its CPAL table names the defined version 0 at full header length", () => {
    expect(wellFormedImage("a.ttf", font(12, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(2, 0))).toBeNull();
  });
});
