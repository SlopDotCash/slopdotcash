// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType 'hmtx' — Horizontal Metrics table;
// OpenType 'post' — PostScript table): 'hmtx' is a required table in every
// OpenType font, and its first longHorMetric record (advanceWidth, lsb) is
// 4 bytes, so an 'hmtx' shorter than 4 bytes holds no complete metric record
// for even the first glyph. A directory carrying a 'post' table with no
// 'hmtx' names glyphs in a font with no horizontal metrics, so
// neither shape is a complete font. For WOFF the original length bounds the
// table. A bitmap-only 'bhed' font with no 'post' is unchanged.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0);
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5);
  bytes.splice(18, 2, 0x03, 0xe8);
  return bytes;
};
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "hmtx" ? new Array<number>(4).fill(0) : [0, 0, 0, 0];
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

describe("scanner sfnt post without hmtx (OpenType hmtx spec: required, first longHorMetric record 4 bytes) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a font whose post is beside its required hmtx table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "post", "hmtx"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["hmtx", "post", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["post", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying post with no hmtx table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "post"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post"]))).toBeNull();
  });
  it("rejects post beside a truncated hmtx shorter than one 4-byte longHorMetric record", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["post", body("post")], ["hmtx", new Array<number>(3).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["post", body("post")], ["hmtx", new Array<number>(1).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["post", body("post")], ["hmtx", [0, 0], 3]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["post", body("post")], ["hmtx", [0, 0], 4]]))).toBe("woff");
  });
  it("rejects duplicate tags beside post in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "post", "hmtx", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "hmtx", "hmtx", "post"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "hmtx", "post", "post"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["post", "post", "hmtx", "head"]))).toBeNull();
  });
});
