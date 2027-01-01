// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'STAT' — Style Attributes Table and
// 'gvar' — Glyph Variations Table tables): a WOFF file wraps an OpenType font, and the 'STAT' table (Style Attributes Table) describes the design axes and named styles of a variable font, and the 'gvar' table (Glyph Variations Table) holds the glyph outline variations those axes drive, so 'STAT' style attributes are meaningful only alongside 'gvar'.
// A WOFF directory with 'STAT' but no 'gvar' describes variable-font style attributes for a font with no 'gvar' table whose glyph variations they could describe, so it is not a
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

describe("scanner WOFF STAT without gvar (WOFF wraps OpenType; OpenType STAT/gvar spec: STAT is meaningful only alongside gvar) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose STAT table has its gvar table", () => {
    expect(wellFormedImage("a.woff", woff(["gvar", "STAT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["STAT", "gvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "gvar", "STAT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF STAT table with no gvar table", () => {
    expect(wellFormedImage("a.woff", woff(["STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "STAT"]))).toBeNull();
  });
  it("rejects a STAT with no gvar whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["STAT", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["STAT", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["STAT", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate STAT and gvar tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["STAT", "STAT", "gvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gvar", "STAT", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gvar", "gvar", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "gvar", "gvar"]))).toBeNull();
  });
});
