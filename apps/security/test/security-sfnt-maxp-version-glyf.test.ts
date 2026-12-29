// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The OpenType 'maxp' table version is fixed by the outline format: version
// 1.0 is defined only for TrueType-flavored fonts carrying a 'glyf' table
// (its extra fields count TrueType glyph data), while CFF/CFF2-flavored
// fonts must use version 0.5, which carries numGlyphs alone. A directory
// pairing version 1.0 with no 'glyf', or version 0.5 with a 'glyf' table,
// does not name a single well-formed font.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0);
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5);
  bytes.splice(18, 2, 0x03, 0xe8);
  return bytes;
};
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const align4 = (value: number): number => Math.ceil(value / 4) * 4;
const maxp = (version: number): number[] => [...u32(version), ...u16(2)];

type Table = readonly [string, ReadonlyArray<number>];
const tables = (spec: ReadonlyArray<Table>): Table[] =>
  spec.map(([tag, body]) => [tag, tag === "head" ? header() : body] as const);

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

// A WOFF whose maxp table is genuinely zlib-compressed (compLength <
// origLength): the version lives in the inflated table, not at the
// directory offset, so the contradiction check must inflate first.
const woffCompressedMaxp = (version: number, outline: string): Uint8Array => {
  const rawMaxp = new Uint8Array(32);
  rawMaxp.set(u32(version));
  const compressed = [...deflateSync(rawMaxp)];
  const list: ReadonlyArray<readonly [string, ReadonlyArray<number>, number]> = [
    ["head", header(), 54],
    ["maxp", compressed, rawMaxp.length],
    [outline, empty, empty.length],
  ];
  const directoryEnd = 44 + 20 * list.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const [tag, table, origLength] of list) {
    entries.push(...ascii(tag), ...u32(offset), ...u32(table.length), ...u32(origLength), ...u32(0));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(list.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entries, ...data]);
};

describe('scanner sfnt maxp version and glyf outlines (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits the maxp version matching the outline format", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", empty], ["maxp", maxp(0x00010000)], ["glyf", empty]]))).toBe("sfnt");
    expect(wellFormedImage("a.otf", sfnt([["head", empty], ["maxp", maxp(0x00005000)], ["CFF ", empty]]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff([["head", empty], ["maxp", maxp(0x00005000)], ["CFF2", empty]]))).toBe("woff");
  });
  it("rejects a maxp version that contradicts the outline format", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", empty], ["maxp", maxp(0x00005000)], ["glyf", empty]]))).toBeNull();
    expect(wellFormedImage("a.otf", sfnt([["head", empty], ["CFF ", empty], ["maxp", maxp(0x00010000)]]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([["head", empty], ["maxp", maxp(0x00010000)]]))).toBeNull();
    expect(wellFormedImage("a.woff", woff([["head", empty], ["maxp", maxp(0x00005000)], ["glyf", empty]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffCompressedMaxp(0x00005000, "glyf"))).toBeNull();
    expect(wellFormedImage("a.woff", woffCompressedMaxp(0x00010000, "CFF "))).toBeNull();
  });
  it("admits a compressed WOFF maxp whose inflated version matches", () => {
    expect(wellFormedImage("a.woff", woffCompressedMaxp(0x00010000, "glyf"))).toBe("woff");
    expect(wellFormedImage("a.woff", woffCompressedMaxp(0x00005000, "CFF "))).toBe("woff");
  });
});
