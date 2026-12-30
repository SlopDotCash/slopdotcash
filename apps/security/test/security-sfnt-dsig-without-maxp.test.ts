import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";
// Spec citation (spec/security/admission.md, "Every reviewed batch covers
// the next unreviewed inventory entries"; OpenType 'maxp' — Maximum Profile
// table, 'DSIG' — Digital Signature table): 'maxp' is a required table in
// every sfnt font, and even its shortest form, version 0.5, is a fixed
// 6-byte record (version, numGlyphs). A directory carrying 'DSIG' signature
// data with no 'maxp' signs a font declaring no glyph count at all, and a
// 'maxp' shorter than 6 bytes is truncated before numGlyphs, so neither
// shape is a complete font. For WOFF the original length bounds the table.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0);
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5);
  bytes.splice(18, 2, 0x03, 0xe8);
  return bytes;
};
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "maxp" ? [0, 0, 0x50, 0, 0, 1] : [0, 0, 0, 0];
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
describe("scanner sfnt DSIG without maxp (OpenType maxp spec: required, 6-byte version-0.5 record)", () => {
  it("admits a font whose DSIG is beside its required maxp table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "DSIG", "maxp"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["maxp", "DSIG", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["DSIG", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying DSIG with no maxp table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "DSIG"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "DSIG", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["DSIG"]))).toBeNull();
  });
  it("rejects DSIG beside a truncated maxp shorter than its 6-byte record", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["DSIG", body("DSIG")], ["maxp", [0, 0, 0x50, 0, 0]]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["DSIG", body("DSIG")], ["maxp", []]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["DSIG", body("DSIG")], ["maxp", [0, 0, 0], 5]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["DSIG", body("DSIG")], ["maxp", [0, 0, 0], 6]]))).toBe("woff");
  });
  it("rejects duplicate maxp tables beside DSIG in either order", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["DSIG", body("DSIG")], ["maxp", body("maxp")], ["maxp", [0, 0, 0x50, 0, 0]]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["DSIG", body("DSIG")], ["maxp", [0, 0, 0x50, 0, 0]], ["maxp", body("maxp")]]))).toBeNull();
  });
});
