// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The sfnt `maxp` table opens with a Fixed version and a uint16 numGlyphs.
// OpenType defines only version 0.5 (6-byte table, CFF outlines) and version
// 1.0 (32-byte table, TrueType outlines), and every font carries at least
// the .notdef glyph, so numGlyphs is never 0.
const font = (version: number, numGlyphs: number, maxpLength = 32): Uint8Array => {
  const bytes = new Uint8Array(100 + maxpLength + ((4 - (maxpLength % 4)) % 4));
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000); // sfntVersion
  view.setUint16(4, 2); // numTables
  bytes.set([0x68, 0x65, 0x61, 0x64], 12); // "head"
  view.setUint32(20, 44); // head offset
  view.setUint32(24, 54); // head length
  bytes.set([0x6d, 0x61, 0x78, 0x70], 28); // "maxp"
  view.setUint32(36, 100); // maxp offset
  view.setUint32(40, maxpLength); // maxp length
  view.setUint32(100, version); // maxp version
  if (maxpLength >= 6) view.setUint16(104, numGlyphs); // maxp numGlyphs
  return bytes;
};

describe('scanner sfnt maxp table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its maxp version and glyph count are real", () => {
    expect(wellFormedImage("a.ttf", font(0x00010000, 1))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(0x00005000, 1, 6))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x00000000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00020000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00010000, 0))).toBeNull();
    expect(wellFormedImage("a.otf", font(0x00005000, 0, 6))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00010000, 1, 6))).toBeNull();
    // maxp is a required sfnt table: a head-only font has no glyph inventory.
    const headOnly = font(0x00010000, 1);
    new DataView(headOnly.buffer).setUint16(4, 1); // numTables: head only
    expect(wellFormedImage("a.ttf", headOnly.subarray(0, 100))).toBeNull();
  });
});
