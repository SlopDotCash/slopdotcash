// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType 'hhea' — Horizontal Header table; 'HVAR' —
// Horizontal Metrics Variation table): 'hhea' is a required table in every
// sfnt font and is a fixed 36 bytes (version, ascender, descender,
// lineGap, advanceWidthMax, minLeftSideBearing, minRightSideBearing,
// xMaxExtent, caretSlopeRise, caretSlopeRun, caretOffset, reserved x4,
// metricDataFormat, numberOfHMetrics). A directory carrying 'HVAR'
// horizontal-metrics variation data with no 'hhea' declares variation deltas for horizontal metrics
// with no horizontal header metrics at all, and an 'hhea' shorter than
// 36 bytes is truncated before the end of that fixed table, so neither
// shape is a complete font. For WOFF the original length bounds the table.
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
  tag === "head" || tag === "bhed" ? header() : tag === "hhea" ? new Array<number>(36).fill(0) : [0, 0, 0, 0];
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
describe("scanner sfnt HVAR without hhea (OpenType hhea spec: required, fixed 36 bytes) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a font whose HVAR is beside its required hhea table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "HVAR", "hhea"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["hhea", "HVAR", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["HVAR", "hhea"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "bloc", "bdat"]))).toBe("sfnt");
  });
  it("rejects a font carrying HVAR with no hhea table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "HVAR"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "HVAR", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["HVAR"]))).toBeNull();
  });
  it("rejects HVAR beside a truncated hhea shorter than its fixed 36 bytes", () => {
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["HVAR", body("HVAR")], ["hhea", new Array<number>(35).fill(0)]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfntSized([["head", header()], ["HVAR", body("HVAR")], ["hhea", []]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["HVAR", body("HVAR")], ["hhea", [0, 0, 0], 35]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["HVAR", body("HVAR")], ["hhea", [0, 0, 0], 36]]))).toBe("woff");
  });
  it("rejects duplicate tags beside HVAR in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "HVAR", "hhea", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["hhea", "hhea", "HVAR", "head"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "HVAR", "HVAR", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["hhea", "HVAR", "HVAR", "head"]))).toBeNull();
  });
});
