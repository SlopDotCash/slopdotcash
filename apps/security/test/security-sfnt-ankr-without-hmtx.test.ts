import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";
// 'hmtx' is a required table in every sfnt font (TrueType- and
// CFF-flavoured alike), beside the equally required tables its glyph
// metrics serve: it holds one longHorMetric record per horizontal
// metric (advanceWidth as a uint16 plus leftSideBearing as an int16),
// so even a single-metric table is 4 bytes. A directory carrying
// 'ankr' anchor points with no 'hmtx' has no horizontal glyph metrics
// at all, and an 'hmtx' shorter than 4 bytes is truncated before the
// end of its first metric record; in WOFF the uncompressed
// origLength decides, not the stored compressed length. Bitmap-only
// 'bhed'/'bloc'/'bdat' fonts without 'ankr' are unchanged.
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
describe("scanner sfnt ankr without hmtx", () => {
  it("admits a font whose ankr is beside its required hmtx table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "ankr", "hmtx"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["hmtx", "ankr", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["ankr", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying ankr with no hmtx table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "ankr"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "ankr", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["ankr"]))).toBeNull();
  });
  it("rejects ankr beside a truncated hmtx shorter than one 4-byte metric record", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["ankr", body("ankr")], ["hmtx", [0, 0, 0]]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["ankr", body("ankr")], ["hmtx", []]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["ankr", body("ankr")], ["hmtx", [0, 0], 3]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["ankr", body("ankr")], ["hmtx", [0, 0, 0], 4]]))).toBe("woff");
  });
});
