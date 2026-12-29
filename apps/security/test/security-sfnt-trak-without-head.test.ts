import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";
// OpenType spec, 'head' table: a required table in every sfnt font
// (TrueType- and CFF-flavoured alike) and exactly 54 bytes long,
// carrying unitsPerEm and the font bounding box that every other
// table's coordinates are scaled by. A directory carrying 'trak'
// tracking values with no 'head' has no scale for those values at
// all, and a 'head' shorter than 54 bytes is truncated before its
// final fields; in WOFF the uncompressed origLength decides, not the
// stored compressed length. Bitmap-only 'bhed'/'bloc'/'bdat' fonts
// without 'trak' are unchanged.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0);
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5);
  bytes.splice(18, 2, 0x03, 0xe8);
  return bytes;
};
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : [0, 0, 0, 0];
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
describe("scanner sfnt trak without head", () => {
  it("admits a font whose trak is beside its required 54-byte head table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "trak"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["trak", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["trak", "head"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying trak with no head table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "trak"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "trak", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["trak"]))).toBeNull();
  });
  it("rejects trak beside a truncated head shorter than the 54-byte table", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header().slice(0, 53)], ["trak", body("trak")]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header().slice(0, 12)], ["trak", body("trak")]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["trak", body("trak")], ["head", [0, 0], 53]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["trak", body("trak")], ["head", [0, 0, 0], 54]]))).toBe("woff");
  });
});
