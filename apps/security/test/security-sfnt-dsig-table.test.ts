// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (dsigLength: number, version: number, signatures: number, flags: number): Uint8Array => {
  const bytes = new Uint8Array(100 + dsigLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "DSIG");
  view.setUint32(36, 100);
  view.setUint32(40, dsigLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (dsigLength >= 4) view.setUint32(100, version);
  if (dsigLength >= 6) view.setUint16(104, signatures);
  if (dsigLength >= 8) view.setUint16(106, flags);
  return bytes;
};

describe('scanner sfnt DSIG table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its DSIG table is version 1 with reserved flags clear and room for every signature record", () => {
    expect(wellFormedImage("a.ttf", font(8, 1, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 1, 1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, 0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 2, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 1, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 1, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(19, 1, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7, 1, 0, 0))).toBeNull();
  });
});
