// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Apple's TrueType Reference Manual defines the 'ankr' table as anchor
// points attached to glyphs of an outline font ('glyf', 'CFF ' or
// 'CFF2'), used by anchor-point kerning. An 'ankr' table in a directory
// carrying no outline table therefore anchors glyphs that do not exist
// and does not name a single well-formed font.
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

describe('scanner sfnt ankr table without outline (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits an ankr table beside the outline table whose glyphs it anchors", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", empty], ["ankr", empty], ["glyf", empty]]))).toBe("sfnt");
    expect(wellFormedImage("a.otf", sfnt([["head", empty], ["ankr", empty], ["CFF ", empty]]))).toBe("sfnt");
    expect(wellFormedImage("a.otf", sfnt([["head", empty], ["ankr", empty], ["CFF2", empty]]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff([["head", empty], ["ankr", empty], ["glyf", empty]]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt([["head", empty], ["glyf", empty]]))).toBe("sfnt");
  });
  it("rejects an ankr table with no glyf, CFF or CFF2 outline table", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", empty], ["ankr", empty]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([["head", empty], ["ankr", empty], ["name", empty]]))).toBeNull();
    expect(wellFormedImage("a.woff", woff([["head", empty], ["ankr", empty]]))).toBeNull();
  });
});
