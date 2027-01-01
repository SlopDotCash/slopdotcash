// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'MERG' — Merge Table and
// 'maxp' — Maximum Profile Table tables): a WOFF file wraps an OpenType font, and the 'MERG' table (Merge Table) records merge classes over glyph IDs that are to be merged into single glyphs during layout, and the 'maxp' table (Maximum Profile Table) records the glyph count bounding those glyph IDs, so 'MERG' is meaningful only alongside 'maxp'.
// A WOFF directory with 'MERG' but no 'maxp' supplies glyph-merge classes over glyph IDs for a font with no 'maxp' table holding the glyph count bounding those IDs, so it is not a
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

describe("scanner WOFF MERG without maxp (WOFF wraps OpenType; OpenType MERG/maxp spec: MERG is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose MERG table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "MERG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["MERG", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "MERG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "name"]))).toBe("woff");
  });
  it("rejects a WOFF MERG table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["MERG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "MERG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MERG", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "MERG"]))).toBeNull();
  });
  it("rejects a MERG with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["MERG", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["MERG", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["MERG", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate MERG and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["MERG", "MERG", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "MERG", "MERG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "MERG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MERG", "maxp", "maxp"]))).toBeNull();
  });
});
