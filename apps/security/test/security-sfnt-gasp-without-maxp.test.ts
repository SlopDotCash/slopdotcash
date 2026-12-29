// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'gasp' declares grid-fitting and scan-conversion behaviour ranges for
// the font's glyphs, whose count lives in 'maxp': even the shortest
// maxp (version 0.5) is a 4-byte version plus the 2-byte numGlyphs.
// Without a 'maxp' table holding at least those 6 bytes the glyphs the
// gasp ranges govern are not counted anywhere.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "maxp" holds the shortest 6-byte maxp (version 0.5 + numGlyphs);
// "maxp:5" is the same tag truncated one byte short of numGlyphs.
// "gasp" holds a version, a range count, and one 4-byte range record.
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed"
    ? header()
    : tag === "gasp"
      ? [0, 1, 0, 1, 0xff, 0xff, 0, 0x0f]
      : tag === "maxp"
        ? [0, 0, 0x50, 0, 0, 1]
        : tag === "maxp:5"
          ? [0, 0, 0x50, 0, 0]
          : [0, 0, 0, 0];
const name = (tag: string): string => (tag === "maxp:5" ? "maxp" : tag);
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

describe('scanner sfnt gasp without maxp (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose gasp ranges are paired with their maxp glyph count", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "gasp", "maxp"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["maxp", "gasp", "head", "STAT"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "gasp", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "glyf"]))).toBe("sfnt");
  });
  it("rejects a font carrying gasp with no maxp glyph count", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "gasp", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "gasp", "maxp:5"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "gasp", "maxp:5"]))).toBeNull();
  });
});
