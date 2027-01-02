// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'MATH' — Math Table and
// 'GDEF' — Glyph Definition Table tables): a WOFF file wraps an OpenType font, and the 'MATH' table (Math Table) contains the constants, glyph variant and glyph assembly information used to lay out mathematical formulas, and the 'GDEF' table (Glyph Definition Table) defines the glyph classes, attachment points and mark attachment classes of the glyphs that mathematical layout is applied to, so 'MATH' is meaningful only alongside 'GDEF'.
// A WOFF directory with 'MATH' but no 'GDEF' supplies mathematical layout information for a font with no 'GDEF' table defining any glyph classes or attachment points for it to apply to, so it is not a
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

describe("scanner WOFF MATH without GDEF (WOFF wraps OpenType; OpenType MATH/GDEF spec: MATH is meaningful only alongside GDEF) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose MATH table has its GDEF table", () => {
    expect(wellFormedImage("a.woff", woff(["GDEF", "MATH"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["MATH", "GDEF"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "GDEF", "MATH"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF MATH table with no GDEF table", () => {
    expect(wellFormedImage("a.woff", woff(["MATH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "MATH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MATH", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "MATH"]))).toBeNull();
  });
  it("rejects a MATH with no GDEF whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MATH", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MATH", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MATH", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate MATH and GDEF tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["MATH", "MATH", "GDEF"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GDEF", "MATH", "MATH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GDEF", "GDEF", "MATH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MATH", "GDEF", "GDEF"]))).toBeNull();
  });
});
