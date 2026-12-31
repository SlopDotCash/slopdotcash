// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'morx' — Extended Glyph Metamorphosis and
// 'maxp' — Maximum Profile tables): a WOFF file wraps an OpenType font, and the 'morx' table (Extended Glyph Metamorphosis) rearranges and substitutes glyphs through extended state-table lookups keyed by the glyphID of each glyph it covers, and those IDs range over the glyph count given by numGlyphs in the 'maxp' table (Maximum Profile), so 'morx' is meaningful only alongside 'maxp'.
// A WOFF directory with 'morx' but no 'maxp' rearranges glyphs by IDs into a glyph set that is not counted anywhere, so it is not a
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

describe("scanner WOFF morx without maxp (WOFF wraps OpenType; OpenType morx/maxp spec: morx is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose morx table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "morx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["morx", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "morx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF morx table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["morx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "morx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["morx", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "morx"]))).toBeNull();
  });
  it("rejects a morx with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["morx", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["morx", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["morx", [0, 0], 2]]))).toBeNull();
  });
  it("rejects a morx whose maxp table is empty", () => {
    expect(wellFormedImage("a.woff", woffSized([["morx", [0, 0, 0, 0]], ["maxp", [], 0]]))).toBeNull();
  });
  it("rejects duplicate morx and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["morx", "morx", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "morx", "morx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "morx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["morx", "maxp", "maxp"]))).toBeNull();
  });
});
