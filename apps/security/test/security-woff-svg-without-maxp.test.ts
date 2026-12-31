// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'SVG ' — Scalable Vector Graphics and
// 'maxp' — Maximum Profile tables): a WOFF file wraps an OpenType font, and the 'SVG ' table (Scalable Vector Graphics) holds an SVG document list whose entries cover glyph ranges given by startGlyphID and endGlyphID, and those IDs range over the glyph count given by numGlyphs in the 'maxp' table (Maximum Profile), so 'SVG ' is meaningful only alongside 'maxp'.
// A WOFF directory with 'SVG ' but no 'maxp' assigns SVG documents to glyph IDs into a glyph set that is not counted anywhere, so it is not a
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

describe("scanner WOFF SVG  without maxp (WOFF wraps OpenType; OpenType SVG /maxp spec: SVG  is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose SVG  table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "SVG "]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["SVG ", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "SVG "]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF SVG  table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["SVG "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "SVG "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["SVG ", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "SVG "]))).toBeNull();
  });
  it("rejects a SVG  with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["SVG ", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["SVG ", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["SVG ", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate SVG  and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["SVG ", "SVG ", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "SVG ", "SVG "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "SVG "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["SVG ", "maxp", "maxp"]))).toBeNull();
  });
});
