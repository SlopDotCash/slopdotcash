// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType 'OS/2' — OS/2 and Windows Metrics table; 'feat' —
// Feature Name table): 'OS/2' is a required table in every OpenType font, and even
// its shortest version 0 layout is 68 bytes, so an 'OS/2' shorter than 68
// bytes is truncated inside the version 0 fields. A directory carrying
// 'feat' feature-name data with no 'OS/2' declares AAT feature names for a font with
// no OS/2 metrics, so neither shape is a complete font. For WOFF the
// original length bounds the table. A bitmap-only 'bhed' font with no
// 'feat' is unchanged.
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
describe("scanner sfnt feat without OS/2 (OpenType OS/2 spec: required, version 0 layout at least 68 bytes) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a font whose feat is beside its required OS/2 table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "feat", "OS/2"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["feat", "OS/2", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["feat", "OS/2"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying feat with no OS/2 table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "feat"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["feat"]))).toBeNull();
  });
  it("rejects feat beside a truncated OS/2 shorter than 68 bytes, inside its version 0 fields", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["feat", body("feat")], ["OS/2", new Array<number>(67).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["feat", body("feat")], ["OS/2", new Array<number>(32).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["feat", body("feat")], ["OS/2", [0, 0, 0, 0], 67]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["feat", body("feat")], ["OS/2", [0, 0, 0, 0], 68]]))).toBe("woff");
  });
  it("rejects duplicate tags beside feat in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2", "feat", "OS/2"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["OS/2", "OS/2", "feat", "head"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2", "feat", "feat"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["feat", "feat", "OS/2", "head"]))).toBeNull();
  });
});
