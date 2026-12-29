// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The 'GDEF' (glyph definition) table classifies glyphs by glyph ID: its
// glyph class definition assigns each glyph a class (base, ligature, mark,
// or component), and its mark attachment class definition and mark glyph
// sets likewise key on glyph IDs, which run from 0 to numGlyphs - 1, where
// numGlyphs is declared by the 'maxp' table. A font carrying 'GDEF' with no
// 'maxp' table classifies glyphs from a glyph set of unstated size, so no
// class entry can be shown to name a glyph the font actually has.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
const body = (tag: string): number[] => (tag === "head" || tag === "bhed" ? header() : [0, 0, 0, 0]);
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const align4 = (value: number): number => Math.ceil(value / 4) * 4;

const sfnt = (tags: ReadonlyArray<string>): Uint8Array => {
  const directoryEnd = 12 + 16 * tags.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const tag of tags) {
    const table = body(tag);
    entries.push(...ascii(tag), ...u32(0), ...u32(offset), ...u32(table.length));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  return new Uint8Array([...u32(0x00010000), ...u16(tags.length), 0, 0, 0, 0, 0, 0, ...entries, ...data]);
};

const woff = (tags: ReadonlyArray<string>): Uint8Array => {
  const directoryEnd = 44 + 20 * tags.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const tag of tags) {
    const table = body(tag);
    entries.push(...ascii(tag), ...u32(offset), ...u32(table.length), ...u32(table.length), ...u32(0));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(tags.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entries, ...data]);
};

describe('scanner sfnt GDEF without maxp (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose GDEF table is bounded by a maxp table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "GDEF", "maxp"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp", "glyf", "GDEF"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "GDEF", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["head", "name"]))).toBe("sfnt");
  });
  it("rejects a font carrying GDEF with no maxp table declaring its glyph count", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "GDEF"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "glyf", "GDEF"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "name", "GDEF"]))).toBeNull();
    expect(wellFormedImage("a.otf", sfnt(["head", "CFF ", "GDEF"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "GDEF"]))).toBeNull();
  });
});
