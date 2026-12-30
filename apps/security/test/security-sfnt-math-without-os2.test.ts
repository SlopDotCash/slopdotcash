// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType 'OS/2' — OS/2 and Windows Metrics table; OpenType
// 'MATH' — Mathematical Typesetting table): 'OS/2' is a required table in every
// OpenType font and even its version 0 layout is 68 bytes, so an 'OS/2'
// shorter than 68 bytes is truncated inside its fields. A directory
// carrying 'MATH' mathematical typesetting data with no 'OS/2' declares math layout
// for a font with no OS/2 metrics, so neither shape is a complete font.
// For WOFF the original length bounds the table. A bitmap-only 'bhed' font
// with no 'MATH' is unchanged.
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
  tag === "head" || tag === "bhed" ? header() : tag === "OS/2" ? new Array<number>(68).fill(0) : [0, 0, 0, 0];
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
describe("scanner sfnt MATH without OS/2 (OpenType OS/2 spec: required, version 0 layout 68 bytes) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a font whose MATH is beside its required OS/2 table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "MATH", "OS/2"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["MATH", "OS/2", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["MATH", "OS/2"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying MATH with no OS/2 table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "MATH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MATH"]))).toBeNull();
  });
  it("rejects MATH beside a truncated OS/2 shorter than 68 bytes, inside its fields", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["MATH", body("MATH")], ["OS/2", new Array<number>(67).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["MATH", body("MATH")], ["OS/2", new Array<number>(32).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["MATH", body("MATH")], ["OS/2", [0, 0, 0, 0], 67]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["MATH", body("MATH")], ["OS/2", [0, 0, 0, 0], 68]]))).toBe("woff");
  });
  it("rejects duplicate tags beside MATH in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "MATH", "OS/2", "OS/2"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2", "OS/2", "MATH"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2", "MATH", "MATH"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["MATH", "MATH", "OS/2", "head"]))).toBeNull();
  });
});
