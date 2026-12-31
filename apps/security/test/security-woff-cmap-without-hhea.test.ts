// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'cmap' — Character to Glyph Index Mapping and
// 'hhea' — Horizontal Header tables): a WOFF file wraps an OpenType font, and the 'cmap' table (Character to Glyph Index Mapping) maps character codes to glyph indices, and the 'hhea' table (Horizontal Header) records the horizontal layout metrics (ascender, descender, and line gap) of the font those glyphs belong to, so 'cmap' is meaningful only alongside 'hhea'.
// A WOFF directory with 'cmap' but no 'hhea' supplies character-to-glyph mapping for a font with no 'hhea' table recording its horizontal layout metrics, so it is not a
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

describe("scanner WOFF cmap without hhea (WOFF wraps OpenType; OpenType cmap/hhea spec: cmap is meaningful only alongside hhea) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose cmap table has its hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["hhea", "cmap"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "hhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "hhea", "cmap"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF cmap table with no hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["cmap"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "cmap"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "cmap"]))).toBeNull();
  });
  it("rejects a cmap with no hhea whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["cmap", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["cmap", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["cmap", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate cmap and hhea tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["cmap", "cmap", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "cmap", "cmap"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "hhea", "cmap"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "hhea", "hhea"]))).toBeNull();
  });
});
