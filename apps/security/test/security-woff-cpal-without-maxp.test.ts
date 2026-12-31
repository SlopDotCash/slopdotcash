// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'cpal' — Color Palette and
// 'maxp' — Maximum Profile tables): a WOFF file wraps an OpenType font, and the 'cpal' table (Color Palette) gives the color palettes that color glyph layers draw on when rendering glyphs identified by glyph ID, and those glyph IDs range over the glyph count given by numGlyphs in the 'maxp' table (Maximum Profile), so 'cpal' is meaningful only alongside 'maxp'.
// A WOFF directory with 'cpal' but no 'maxp' palettes colors for glyph IDs into a glyph set that is counted nowhere, so it is not a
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

describe("scanner WOFF cpal without maxp (WOFF wraps OpenType; OpenType cpal/maxp spec: cpal is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose cpal table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "cpal"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cpal", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "cpal"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF cpal table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["cpal"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "cpal"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cpal", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "cpal"]))).toBeNull();
  });
  it("rejects a cpal with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["cpal", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["cpal", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["cpal", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate cpal and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["cpal", "cpal", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "cpal", "cpal"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "cpal"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cpal", "maxp", "maxp"]))).toBeNull();
  });
});
