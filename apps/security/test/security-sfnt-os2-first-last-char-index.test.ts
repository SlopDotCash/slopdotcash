// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (first: number, last: number, os2Length = 96): Uint8Array => {
  const bytes = new Uint8Array(56 + os2Length);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "OS/2");
  view.setUint32(36, 56);
  view.setUint32(40, os2Length);
  view.setUint16(56, 4);
  if (os2Length >= 66) view.setUint16(56 + 64, first);
  if (os2Length >= 68) view.setUint16(56 + 66, last);
  return bytes;
};

describe('scanner sfnt OS/2 first/last char index (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its OS/2 first char index does not exceed its last char index", () => {
    expect(wellFormedImage("a.ttf", font(0x20, 0x7e))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x41, 0x41))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0, 0xffff))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x20, 0x7e, 68))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x7e, 0x20))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x100, 0xff))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0xffff, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x20, 0x7e, 67))).toBeNull();
  });
});
