// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'kern' — Kerning and
// 'maxp' — Maximum Profile tables): a WOFF file wraps an OpenType font, and the 'kern' table (Kerning) stores kerning pairs whose left and right entries are glyph indices, and those indices range over the glyph count given by numGlyphs in the 'maxp' table (Maximum Profile), so 'kern' is meaningful only alongside 'maxp'.
// A WOFF directory with 'kern' but no 'maxp' kerns glyph pairs by indices into a glyph set that is not counted anywhere, so it is not a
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

describe("scanner WOFF kern without maxp (WOFF wraps OpenType; OpenType kern/maxp spec: kern is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose kern table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "kern"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["kern", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "kern"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["glyf", "head"]))).toBe("woff");
  });
  it("rejects a WOFF kern table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["kern"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "kern"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["kern", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "kern"]))).toBeNull();
  });
  it("rejects a kern with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["kern", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["kern", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["kern", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate kern and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["kern", "kern", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "kern", "kern"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "kern"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["kern", "maxp", "maxp"]))).toBeNull();
  });
});
