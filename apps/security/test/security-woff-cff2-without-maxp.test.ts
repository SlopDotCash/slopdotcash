// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'CFF2' — Compact Font Format Version 2 and
// 'maxp' — Maximum Profile tables): a WOFF file wraps an OpenType font, and the 'CFF2' table (Compact Font Format Version 2) holds a CharStrings INDEX with one charstring per glyph in the font, and how many glyphs the font has is numGlyphs in the 'maxp' table (Maximum Profile), so 'CFF2' is meaningful only alongside 'maxp'.
// A WOFF directory with 'CFF2' but no 'maxp' holds charstrings for a glyph set that is not counted anywhere, so it is not a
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

describe("scanner WOFF CFF2 without maxp (WOFF wraps OpenType; OpenType CFF2/maxp spec: CFF2 is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose CFF2 table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "CFF2"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF2", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "CFF2"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF CFF2 table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["CFF2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "CFF2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF2", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "CFF2"]))).toBeNull();
  });
  it("rejects a CFF2 with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["CFF2", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["CFF2", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["CFF2", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate CFF2 and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["CFF2", "CFF2", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "CFF2", "CFF2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "CFF2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF2", "maxp", "maxp"]))).toBeNull();
  });
});
