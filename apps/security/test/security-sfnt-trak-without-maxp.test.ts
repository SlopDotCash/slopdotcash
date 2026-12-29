// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'trak' (tracking) carries, for each track and point size, an array of
// per-glyph tracking values whose length is numGlyphs, the glyph count
// declared by 'maxp' (a required table in an OpenType font). Without a
// 'maxp' table that per-glyph array has no declared length and the glyph
// set it indexes has no declared size.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "maxp" is a 6-byte v0.5 table (numGlyphs uint16 at offset 4);
// "maxp:4" is the same tag truncated before numGlyphs.
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "maxp" ? [0, 0, 0x50, 0, 0, 1] : tag === "maxp:4" ? [0, 0, 0x50, 0] : [0, 0, 0, 0];
const name = (tag: string): string => (tag === "maxp:4" ? "maxp" : tag);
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
    entries.push(...ascii(name(tag)), ...u32(0), ...u32(offset), ...u32(table.length));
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
    entries.push(...ascii(name(tag)), ...u32(offset), ...u32(table.length), ...u32(table.length), ...u32(0));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(tags.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entries, ...data]);
};

describe('scanner sfnt trak without maxp (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose trak per-glyph values are bounded by maxp", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "trak", "maxp"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp", "trak", "glyf"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "trak", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["head", "glyf"]))).toBe("sfnt");
  });
  it("rejects a font carrying trak with no maxp table defining its glyph count", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "trak"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "trak", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "trak"]))).toBeNull();
  });
  it("rejects a font whose maxp is truncated below the numGlyphs field", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "trak", "maxp:4"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "trak", "maxp:4"]))).toBeNull();
  });
});
