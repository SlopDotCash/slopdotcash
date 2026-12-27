// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (major: number, minor: number): Uint8Array => {
  const bytes = new Uint8Array(84);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 1);
  bytes.set([0x68, 0x65, 0x61, 0x64], 12);
  view.setUint32(20, 28);
  view.setUint32(24, 54);
  view.setUint16(28, major);
  view.setUint16(30, minor);
  return bytes;
};

describe('scanner sfnt head version (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its head table version is 1.0", () => {
    expect(wellFormedImage("a.ttf", font(1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0xffff, 0xffff))).toBeNull();
  });
  it("checks the bhed version for upper-case font extensions", () => {
    const bitmap = font(1, 0);
    bitmap.set([0x62, 0x68, 0x65, 0x64], 12);
    expect(wellFormedImage("a.TTF", bitmap)).toBe("sfnt");
    new DataView(bitmap.buffer).setUint16(30, 1);
    expect(wellFormedImage("a.OTF", bitmap)).toBeNull();
  });
});
