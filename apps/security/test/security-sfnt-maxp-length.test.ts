// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType maxp table): every maximum profile table
// begins with a Version16Dot16 table version followed by numGlyphs,
// the uint16 glyph count. Those two fields occupy 6 bytes in total
// (the CFF form of the table is exactly those 6 bytes), so a maxp
// table shorter than 6 bytes cannot carry the glyph count it exists
// to declare, and a font carrying such a truncated maxp is not a
// well-formed sfnt font. Duplicate table tags are rejected by the
// directory walk before this guard is reached.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const u16 = (value: number): number[] => [(value >>> 8) & 0xff, value & 0xff];
const align4 = (value: number): number => Math.ceil(value / 4) * 4;

// Minimal sfnt font: offset table, one directory record per table,
// then each table body at a 4-byte aligned offset.
const sfnt = (tables: ReadonlyArray<readonly [string, number]>): Uint8Array => {
  const directoryEnd = 12 + 16 * tables.length;
  let offset = directoryEnd;
  const records: number[] = [];
  const bodies: number[] = [];
  for (const [tag, length] of tables) {
    records.push(...ascii(tag), ...u32(0), ...u32(offset), ...u32(length));
    bodies.push(...new Array<number>(align4(length)).fill(0));
    offset += align4(length);
  }
  return new Uint8Array([...u32(0x00010000), ...u16(tables.length), ...u16(0), ...u16(0), ...u16(0), ...records, ...bodies]);
};

describe("scanner sfnt maxp table length (OpenType maxp version and numGlyphs) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a font whose maxp table is 6 bytes", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 54], ["maxp", 6]]))).toBe("sfnt");
  });
  it("admits a font whose maxp table is longer than 6 bytes", () => {
    expect(wellFormedImage("a.ttf", sfnt([["maxp", 32], ["head", 54]]))).toBe("sfnt");
  });
  it("admits a font with no maxp table, unchanged", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 54]]))).toBe("sfnt");
  });
  it("rejects a font whose maxp table is 5 bytes", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 54], ["maxp", 5]]))).toBeNull();
  });
  it("rejects a font whose maxp table is 4 bytes, in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt([["maxp", 4], ["head", 54]]))).toBeNull();
  });
  it("rejects a font whose maxp table is empty", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 54], ["maxp", 0]]))).toBeNull();
  });
  it("rejects duplicate maxp tables before the length guard", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 54], ["maxp", 6], ["maxp", 6]]))).toBeNull();
  });
});
