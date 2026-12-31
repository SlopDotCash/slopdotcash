// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'GDEF' — Glyph Definition and
// 'GSUB' — Glyph Substitution tables): a WOFF file wraps an OpenType font, and the 'GDEF' table (Glyph Definition) classifies glyphs and defines the mark glyph sets and attachment points that glyph-substitution lookups in the 'GSUB' table (Glyph Substitution) consume, so 'GDEF' is meaningful only alongside 'GSUB'.
// A WOFF directory with 'GDEF' but no 'GSUB' defines glyph classes, mark glyph sets, and attachment points that no glyph-substitution lookup can consume, so it is not a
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

describe("scanner WOFF GDEF without GSUB (WOFF wraps OpenType; OpenType GDEF/GSUB spec: GDEF is meaningful only alongside GSUB) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose GDEF table has its GSUB table", () => {
    expect(wellFormedImage("a.woff", woff(["GSUB", "GDEF"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["GDEF", "GSUB"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "GSUB", "GDEF"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF GDEF table with no GSUB table", () => {
    expect(wellFormedImage("a.woff", woff(["GDEF"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "GDEF"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GDEF", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "GDEF"]))).toBeNull();
  });
  it("rejects a GDEF with no GSUB whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["GDEF", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["GDEF", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["GDEF", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate GDEF and GSUB tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["GDEF", "GDEF", "GSUB"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GSUB", "GDEF", "GDEF"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GSUB", "GSUB", "GDEF"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GDEF", "GSUB", "GSUB"]))).toBeNull();
  });
});
