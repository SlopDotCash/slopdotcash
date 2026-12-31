// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'vhea' — Vertical Header and
// 'maxp' — Maximum Profile tables): a WOFF file wraps an OpenType font, and the 'vhea' table (Vertical Header) declares numberOfVMetrics, the count of vertical metric entries that apply across the font's glyphs, and how many glyphs the font has is numGlyphs in the 'maxp' table (Maximum Profile), so 'vhea' is meaningful only alongside 'maxp'.
// A WOFF directory with 'vhea' but no 'maxp' declares vertical metrics across a glyph set that is not counted anywhere, so it is not a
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

describe("scanner WOFF vhea without maxp (WOFF wraps OpenType; OpenType vhea/maxp spec: vhea is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose vhea table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "vhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["vhea", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "vhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF vhea table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["vhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vhea", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "vhea"]))).toBeNull();
  });
  it("rejects a vhea with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["vhea", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["vhea", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["vhea", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate vhea and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["vhea", "vhea", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "vhea", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vhea", "maxp", "maxp"]))).toBeNull();
  });
});
