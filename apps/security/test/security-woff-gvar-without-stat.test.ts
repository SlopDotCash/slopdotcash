// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'gvar' — Glyph Variations Table and
// 'STAT' — Style Attributes Table tables): a WOFF file wraps an OpenType font, and the 'gvar' table (Glyph Variations Table) holds per-glyph variation data that adjusts glyph outline points across the variation axes of the font, and the 'STAT' table (Style Attributes Table) records the design axes and axis values that name that variation space, so 'gvar' is meaningful only alongside 'STAT'.
// A WOFF directory with 'gvar' but no 'STAT' supplies per-glyph variation data for a font with no 'STAT' table recording its design axes and axis values, so it is not a
// complete font.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const align4 = (value: number): number => Math.ceil(value / 4) * 4;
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
const woff = (tags: ReadonlyArray<string>): Uint8Array => woffSized(tags.map((tag) => [tag, [0, 0, 0, 0]] as const));

describe("scanner WOFF gvar without STAT (WOFF wraps OpenType; OpenType gvar/STAT spec: gvar is meaningful only alongside STAT) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose gvar table has its STAT table", () => {
    expect(wellFormedImage("a.woff", woff(["STAT", "gvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["gvar", "STAT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "STAT", "gvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF gvar table with no STAT table", () => {
    expect(wellFormedImage("a.woff", woff(["gvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "gvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gvar", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "gvar"]))).toBeNull();
  });
  it("rejects a gvar with no STAT whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["gvar", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["gvar", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["gvar", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate gvar and STAT tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["gvar", "gvar", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "gvar", "gvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "STAT", "gvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gvar", "STAT", "STAT"]))).toBeNull();
  });
});
