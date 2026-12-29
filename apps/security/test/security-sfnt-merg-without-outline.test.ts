// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// OpenType defines the 'MERG' (merge) table as merge classes over the
// font's glyphs, grouping glyph IDs whose outlines may merge when a
// variable font's instances are interpolated. A 'MERG' table in a
// directory carrying no outline table ('glyf', 'CFF ' or 'CFF2') groups
// glyphs that do not exist, and does not name a single well-formed font.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0);
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5);
  bytes.splice(18, 2, 0x03, 0xe8);
  return bytes;
};
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const align4 = (value: number): number => Math.ceil(value / 4) * 4;

type Table = readonly [string, ReadonlyArray<number>];
const tables = (spec: ReadonlyArray<Table>): Table[] =>
  spec.map(([tag, body]) => [tag, tag === "head" || tag === "bhed" ? header() : body] as const);

const sfnt = (spec: ReadonlyArray<Table>): Uint8Array => {
  const list = tables(spec);
  const directoryEnd = 12 + 16 * list.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const [tag, table] of list) {
    entries.push(...ascii(tag), ...u32(0), ...u32(offset), ...u32(table.length));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  return new Uint8Array([...u32(0x00010000), ...u16(list.length), 0, 0, 0, 0, 0, 0, ...entries, ...data]);
};

const woff = (spec: ReadonlyArray<Table>): Uint8Array => {
  const list = tables(spec);
  const directoryEnd = 44 + 20 * list.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const [tag, table] of list) {
    entries.push(...ascii(tag), ...u32(offset), ...u32(table.length), ...u32(table.length), ...u32(0));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(list.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entries, ...data]);
};

const empty: number[] = [0, 0, 0, 0];

describe('scanner sfnt MERG table without an outline table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a MERG table beside an outline table", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", empty], ["MERG", empty], ["glyf", empty]]))).toBe("sfnt");
    expect(wellFormedImage("a.otf", sfnt([["head", empty], ["MERG", empty], ["CFF ", empty]]))).toBe("sfnt");
    expect(wellFormedImage("a.otf", sfnt([["head", empty], ["CFF2", empty], ["MERG", empty]]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff([["head", empty], ["MERG", empty], ["glyf", empty]]))).toBe("woff");
  });
  it("rejects a MERG table with no outline table", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", empty], ["MERG", empty]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([["head", empty], ["MERG", empty], ["fvar", empty]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([["head", empty], ["MERG", empty], ["name", empty], ["cmap", empty]]))).toBeNull();
    expect(wellFormedImage("a.woff", woff([["head", empty], ["MERG", empty]]))).toBeNull();
  });
});
