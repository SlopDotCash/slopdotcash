// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The 'hvar' (horizontal metrics variations) advance-width and left-side-
// bearing mappings are delta-set index maps indexed by glyph ID
// 0..numGlyphs-1, where numGlyphs is declared in the 'maxp' table (a null
// mapping likewise uses glyph IDs directly as delta-set indices). A font
// carrying 'hvar' with no 'maxp' table declares glyph-indexed variation
// mappings over a glyph set of unstated size.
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

describe('scanner sfnt hvar without maxp (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose hvar glyph-indexed mappings are bounded by a maxp table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "hvar", "maxp"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp", "glyf", "hvar"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "hvar", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["head", "name"]))).toBe("sfnt");
  });
  it("rejects a font carrying hvar with no maxp table declaring its glyph count", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "hvar"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "glyf", "hvar"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "name", "hvar"]))).toBeNull();
    expect(wellFormedImage("a.otf", sfnt(["head", "CFF ", "hvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "hvar"]))).toBeNull();
  });
});
