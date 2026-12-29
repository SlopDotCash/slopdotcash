import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";
// OpenType spec, 'cmap' table: a required table in every sfnt font
// (TrueType- and CFF-flavoured alike), opening with a 4-byte header
// (uint16 version, uint16 numTables) that maps character codes to
// glyph indices. A directory carrying 'vhea' vertical metrics with
// no 'cmap' has glyphs no character code can reach, and a 'cmap'
// shorter than 4 bytes is truncated inside that header; in WOFF the
// uncompressed origLength decides, not the stored compressed
// length. Bitmap-only 'bhed'/'bloc'/'bdat' fonts without 'vhea' are
// unchanged.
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
describe("scanner sfnt vhea without cmap", () => {
  it("admits a font whose vhea is beside its required cmap table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "vhea", "cmap"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["cmap", "vhea", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["vhea", "cmap"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying vhea with no cmap table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "vhea", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vhea"]))).toBeNull();
  });
  it("rejects vhea beside a cmap truncated inside its 4-byte header", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["vhea", body("vhea")], ["cmap", [0, 0, 0]]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["vhea", body("vhea")], ["cmap", [0, 0]]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["vhea", body("vhea")], ["cmap", [0], 3]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["vhea", body("vhea")], ["cmap", [0, 0], 4]]))).toBe("woff");
  });
});
