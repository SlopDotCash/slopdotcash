// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus an EBLC table at 56.
// EBLC is version 2.0, a uint32 numSizes, then one 48-byte BitmapSizeTable
// per strike: index-subtable fields (16 bytes), horizontal and vertical
// line metrics (12 bytes each), startGlyphIndex and endGlyphIndex
// (uint16 each), ppemX, ppemY, bitDepth (1, 2, 4, or 8 for EBLC), and
// flags (only bit 0 horizontal / bit 1 vertical are defined).
interface Strike {
  indexOffset?: number;
  indexSize?: number;
  indexCount?: number;
  indexBytes?: number;
  start?: number;
  end?: number;
  ppemX?: number;
  ppemY?: number;
  bitDepth?: number;
  flags?: number;
}
const font = (strikes?: ReadonlyArray<Strike>, version = 0x00020000, extra = 0): Uint8Array => {
  const count = strikes === undefined ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const eblcOffset = headOffset + 12;
  const eblcLength = strikes === undefined ? 0 : 8 + 48 * strikes.length + strikes.reduce((sum, s) => sum + (s.indexBytes ?? 8), 0) + extra;
  const total = strikes === undefined ? headOffset + 12 : eblcOffset + Math.ceil(eblcLength / 4) * 4;
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, count);
  tag(12, "head");
  view.setUint32(20, headOffset);
  view.setUint32(24, 12);
  if (strikes !== undefined) {
    tag(28, "EBLC");
    view.setUint32(36, eblcOffset);
    view.setUint32(40, eblcLength);
    view.setUint32(eblcOffset, version);
    view.setUint32(eblcOffset + 4, strikes.length);
    let indexAt = 8 + 48 * strikes.length;
    strikes.forEach((strike, index) => {
      const record = eblcOffset + 8 + 48 * index;
      view.setUint32(record, strike.indexOffset ?? indexAt);
      view.setUint32(record + 4, strike.indexSize ?? (strike.indexBytes ?? 8));
      view.setUint32(record + 8, strike.indexCount ?? 1);
      indexAt += strike.indexBytes ?? 8;
      view.setUint16(record + 40, strike.start ?? 0);
      view.setUint16(record + 42, strike.end ?? 0xff);
      bytes[record + 44] = strike.ppemX ?? 16;
      bytes[record + 45] = strike.ppemY ?? 16;
      bytes[record + 46] = strike.bitDepth ?? 1;
      bytes[record + 47] = strike.flags ?? 1;
    });
  }
  return bytes;
};

describe('scanner sfnt EBLC table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every EBLC strike names a real bitmap size", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([{}]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([{ start: 0x41, end: 0x41, ppemX: 1, ppemY: 255, bitDepth: 8, flags: 3 }]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([{ bitDepth: 2 }, { start: 0x100, end: 0x1ff, bitDepth: 4, flags: 2 }]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([{ start: 0x100, end: 0xff }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ ppemX: 0 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ ppemY: 0 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ bitDepth: 0 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ bitDepth: 3 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ bitDepth: 32 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ flags: 4 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ flags: 0x80 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{}, { start: 9, end: 8 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{}], 0x00010000))).toBeNull();
    // A realistic strike carries its index area after the records
    // (8 + 48 + 16 = 72 bytes); dangling index fields are refused.
    expect(wellFormedImage("a.ttf", font([{ indexBytes: 16 }]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font([{ indexOffset: 0 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ indexOffset: 8 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ indexCount: 0 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ indexCount: 2 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ indexSize: 4096 }]))).toBeNull();
    expect(wellFormedImage("a.ttf", font([{ indexOffset: 0, indexSize: 0, indexCount: 0 }], 0x00020000, 4))).toBeNull();
  });
});
