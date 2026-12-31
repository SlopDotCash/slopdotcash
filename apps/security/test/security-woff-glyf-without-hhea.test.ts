// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'glyf' — Glyph Data and
// 'hhea' — Horizontal Header tables): a WOFF file wraps an OpenType font, and the 'glyf' table (Glyph Data) contains the glyph descriptions of the font, and the 'hhea' table (Horizontal Header) records the horizontal layout metrics of the font those glyphs belong to, so 'glyf' is meaningful only alongside 'hhea'.
// A WOFF directory with 'glyf' but no 'hhea' supplies glyph descriptions for a font with no 'hhea' table recording its horizontal layout metrics, so it is not a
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

describe("scanner WOFF glyf without hhea (WOFF wraps OpenType; OpenType glyf/hhea spec: glyf is meaningful only alongside hhea) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose glyf table has its hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["hhea", "glyf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["glyf", "hhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "hhea", "glyf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF glyf table with no hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "cmap", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "glyf"]))).toBeNull();
  });
  it("rejects a glyf with no hhea whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["cmap", [0, 0, 0, 0]], ["glyf", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["cmap", [0, 0, 0, 0]], ["glyf", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["cmap", [0, 0, 0, 0]], ["glyf", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate glyf and hhea tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["glyf", "glyf", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "glyf", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "hhea", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "hhea", "hhea"]))).toBeNull();
  });
});
