// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'MVAR' — Metrics Variations Table and
// 'STAT' — Style Attributes Table tables): a WOFF file wraps an OpenType font, and the 'MVAR' table (Metrics Variations Table) contains variation data for font-wide metrics across the font variation axes, and the 'STAT' table (Style Attributes Table) defines those variation axes and their style attributes that the metric variations are keyed to, so 'MVAR' is meaningful only alongside 'STAT'.
// A WOFF directory with 'MVAR' but no 'STAT' supplies font-wide metric variation data for a font with no 'STAT' table defining any variation axes or style attributes for it to be keyed to, so it is not a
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

describe("scanner WOFF MVAR without STAT (WOFF wraps OpenType; OpenType MVAR/STAT spec: MVAR is meaningful only alongside STAT) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose MVAR table has its STAT table", () => {
    expect(wellFormedImage("a.woff", woff(["STAT", "MVAR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["MVAR", "STAT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "STAT", "MVAR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF MVAR table with no STAT table", () => {
    expect(wellFormedImage("a.woff", woff(["MVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "MVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MVAR", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "MVAR"]))).toBeNull();
  });
  it("rejects a MVAR with no STAT whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MVAR", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MVAR", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MVAR", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate MVAR and STAT tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["MVAR", "MVAR", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "MVAR", "MVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "STAT", "MVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MVAR", "STAT", "STAT"]))).toBeNull();
  });
});
