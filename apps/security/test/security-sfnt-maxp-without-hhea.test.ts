// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'hhea' is a required table in every sfnt font: its fixed 36-byte
// header carries the ascender, descender and numberOfHMetrics that
// lay out the horizontal metrics for the glyphs 'maxp' counts.
// A directory carrying 'maxp' with no 'hhea' counts glyphs with no
// horizontal header at all, and an 'hhea' shorter than 36 bytes is
// truncated before numberOfHMetrics (its final field, at offset 34).
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "maxp" ? [0, 1, 0, 0, 0, 1] : tag === "hhea" ? [...new Array<number>(34).fill(0), 0, 1] : [0, 0, 0, 0];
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

const sfntSized = (pairs: ReadonlyArray<readonly [string, number[]]>): Uint8Array => {
  const directoryEnd = 12 + 16 * pairs.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const [tag, table] of pairs) {
    entries.push(...ascii(tag), ...u32(0), ...u32(offset), ...u32(table.length));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  return new Uint8Array([...u32(0x00010000), ...u16(pairs.length), 0, 0, 0, 0, 0, 0, ...entries, ...data]);
};

const woffSized = (pairs: ReadonlyArray<readonly [string, number[], number?]>): Uint8Array => {
  const directoryEnd = 44 + 20 * pairs.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const [tag, table, orig] of pairs) {
    entries.push(...ascii(tag), ...u32(offset), ...u32(table.length), ...u32(orig ?? table.length), ...u32(0));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(pairs.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entries, ...data]);
};
describe('scanner sfnt maxp without hhea (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose maxp is beside its required hhea table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp", "hhea"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["hhea", "maxp", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["maxp", "hhea"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying maxp with no hhea table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp"]))).toBeNull();
  });
  it("rejects maxp beside a truncated hhea shorter than its fixed 36-byte header", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["maxp", body("maxp")], ["hhea", new Array<number>(35).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["maxp", body("maxp")], ["hhea", []]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", body("maxp")], ["hhea", [0, 0, 0], 35]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", body("maxp")], ["hhea", [0, 0, 0], 36]]))).toBe("woff");
  });
});
