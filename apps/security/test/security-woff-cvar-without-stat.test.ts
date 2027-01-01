// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'cvar' — CVT Variations Table and
// 'STAT' — Style Attributes Table tables): a WOFF file wraps an OpenType font, and the 'cvar' table (CVT Variations Table) holds variation data for control value table entries across the variation axes of the font, and the 'STAT' table (Style Attributes Table) records the design axes and axis values that name that variation space, so 'cvar' is meaningful only alongside 'STAT'.
// A WOFF directory with 'cvar' but no 'STAT' supplies control-value variation data for a font with no 'STAT' table recording its design axes and axis values, so it is not a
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

describe("scanner WOFF cvar without STAT (WOFF wraps OpenType; OpenType cvar/STAT spec: cvar is meaningful only alongside STAT) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose cvar table has its STAT table", () => {
    expect(wellFormedImage("a.woff", woff(["STAT", "cvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cvar", "STAT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "STAT", "cvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF cvar table with no STAT table", () => {
    expect(wellFormedImage("a.woff", woff(["cvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "cvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cvar", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "cvar"]))).toBeNull();
  });
  it("rejects a cvar with no STAT whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["cvar", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["cvar", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["cvar", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate cvar and STAT tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["cvar", "cvar", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "cvar", "cvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "STAT", "cvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cvar", "STAT", "STAT"]))).toBeNull();
  });
});
