// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType 'maxp' — Maximum Profile table;
// Apple 'ltag' — Language Tag table): 'maxp' is a required table in every
// OpenType font, and its header alone (version, numGlyphs) is 6 bytes (the
// version 0.5 form; version 1.0 adds further fields), so a 'maxp' shorter
// than 6 bytes is truncated inside its header. A directory carrying an
// 'ltag' language-tag table with no 'maxp' declares language tags for a font
// with no maximum profile table, so neither shape is a complete font. For
// WOFF the original length bounds the table. A bitmap-only 'bhed' font with
// no 'ltag' is unchanged.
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
  tag === "head" || tag === "bhed" ? header() : tag === "maxp" ? new Array<number>(6).fill(0) : [0, 0, 0, 0];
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

describe("scanner sfnt ltag without maxp (OpenType maxp spec: required, header 6 bytes) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a font whose ltag is beside its required maxp table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "ltag", "maxp"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["maxp", "ltag", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["ltag", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying ltag with no maxp table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "ltag"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "ltag"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["ltag"]))).toBeNull();
  });
  it("rejects ltag beside a truncated maxp shorter than its 6-byte header", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["ltag", body("ltag")], ["maxp", new Array<number>(5).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["ltag", body("ltag")], ["maxp", new Array<number>(1).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["ltag", body("ltag")], ["maxp", [0, 0], 5]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["ltag", body("ltag")], ["maxp", [0, 0], 6]]))).toBe("woff");
  });
  it("rejects duplicate tags beside ltag in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "ltag", "maxp", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp", "maxp", "ltag"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp", "ltag", "ltag"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["ltag", "ltag", "maxp", "head"]))).toBeNull();
  });
});
