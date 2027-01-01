// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'VVAR' — Vertical Metrics Variation Table and
// 'gvar' — Glyph Variation Table tables): a WOFF file wraps an OpenType font, and the 'VVAR' table (Vertical Metrics Variation Table) provides variation deltas for vertical advance heights and side bearings across a variable font's design space, and the 'gvar' table (Glyph Variation Table) provides the glyph outline variation data for that same design space, so 'VVAR' metrics variation is meaningful only alongside 'gvar'.
// A WOFF directory with 'VVAR' but no 'gvar' supplies vertical metrics variation data for a font with no 'gvar' table carrying any glyph outline variation for the design space, so it is not a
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

describe("scanner WOFF VVAR without gvar (WOFF wraps OpenType; OpenType VVAR/gvar spec: VVAR is meaningful only alongside gvar) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose VVAR table has its gvar table", () => {
    expect(wellFormedImage("a.woff", woff(["gvar", "VVAR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["VVAR", "gvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "gvar", "VVAR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF VVAR table with no gvar table", () => {
    expect(wellFormedImage("a.woff", woff(["VVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "VVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VVAR", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "VVAR"]))).toBeNull();
  });
  it("rejects a VVAR with no gvar whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VVAR", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VVAR", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VVAR", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate VVAR and gvar tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["VVAR", "VVAR", "gvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gvar", "VVAR", "VVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gvar", "gvar", "VVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VVAR", "gvar", "gvar"]))).toBeNull();
  });
});
