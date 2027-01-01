// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'MATH' — Math Table and
// 'GPOS' — Glyph Positioning Table tables): a WOFF file wraps an OpenType font, and the 'MATH' table (Math Table) provides mathematical typesetting constants, glyph variants and assembly data used to position math glyphs, and the 'GPOS' table (Glyph Positioning Table) provides the glyph-positioning adjustments that layout applies, so 'MATH' positioning data is meaningful only alongside 'GPOS'.
// A WOFF directory with 'MATH' but no 'GPOS' supplies math typesetting positioning data for a font with no 'GPOS' table providing any glyph-positioning adjustments, so it is not a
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

describe("scanner WOFF MATH without GPOS (WOFF wraps OpenType; OpenType MATH/GPOS spec: MATH is meaningful only alongside GPOS) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose MATH table has its GPOS table", () => {
    expect(wellFormedImage("a.woff", woff(["GPOS", "MATH"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["MATH", "GPOS"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "GPOS", "MATH"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF MATH table with no GPOS table", () => {
    expect(wellFormedImage("a.woff", woff(["MATH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "MATH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MATH", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "MATH"]))).toBeNull();
  });
  it("rejects a MATH with no GPOS whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MATH", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MATH", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MATH", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate MATH and GPOS tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["MATH", "MATH", "GPOS"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GPOS", "MATH", "MATH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GPOS", "GPOS", "MATH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MATH", "GPOS", "GPOS"]))).toBeNull();
  });
});
