// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus an OS/2 table at 56 whose
// length and fsSelection are given. fsSelection is the uint16 at OS/2 offset
// 62: bits 0-9 are defined (italic, underscore, negative, outlined,
// strikeout, bold, regular, use-typo-metrics, wws, oblique) and bits 10-15
// are reserved and must be zero.
const font = (os2?: { length: number; fsSelection?: number }): Uint8Array => {
  const count = os2 === undefined ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const os2Offset = headOffset + 12;
  const total = os2 === undefined ? headOffset + 12 : os2Offset + Math.ceil(os2.length / 4) * 4;
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, count);
  tag(12, "head");
  view.setUint32(20, headOffset);
  view.setUint32(24, 12);
  if (os2 !== undefined) {
    tag(28, "OS/2");
    view.setUint32(36, os2Offset);
    view.setUint32(40, os2.length);
    if (os2.length >= 64) view.setUint16(os2Offset + 62, os2.fsSelection ?? 0x0040);
  }
  return bytes;
};

describe('scanner sfnt OS/2 table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its OS/2 fsSelection sets no reserved bits", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 68 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 96, fsSelection: 0x0000 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 96, fsSelection: 0x0001 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 96, fsSelection: 0x03ff }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 64, fsSelection: 0x0200 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 96, fsSelection: 0x0400 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 96, fsSelection: 0x8000 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 96, fsSelection: 0xfc40 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 68, fsSelection: 0xffff }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 63 }))).toBeNull();
  });
});
