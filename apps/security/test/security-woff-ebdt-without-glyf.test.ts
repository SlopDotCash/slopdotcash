// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'EBDT' — Embedded Bitmap Data Table and
// 'glyf' — Glyph Data Table tables): a WOFF file wraps an OpenType font, and the 'EBDT' table (Embedded Bitmap Data Table) contains the embedded bitmap glyph images that supplement the outline glyphs, and the 'glyf' table (Glyph Data Table) contains the glyph outlines those bitmaps stand in for at small sizes, so 'EBDT' is meaningful only alongside 'glyf'.
// A WOFF directory with 'EBDT' but no 'glyf' supplies embedded bitmap glyph data for a font with no 'glyf' table holding the glyph outlines they supplement, so it is not a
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

describe("scanner WOFF EBDT without glyf (WOFF wraps OpenType; OpenType EBDT/glyf spec: EBDT is meaningful only alongside glyf) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose EBDT table has its glyf table", () => {
    expect(wellFormedImage("a.woff", woff(["glyf", "EBDT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["EBDT", "glyf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf", "EBDT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF EBDT table with no glyf table", () => {
    expect(wellFormedImage("a.woff", woff(["EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBDT", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "EBDT"]))).toBeNull();
  });
  it("rejects a EBDT with no glyf whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["EBDT", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["EBDT", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["EBDT", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate EBDT and glyf tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["EBDT", "EBDT", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "EBDT", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "glyf", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBDT", "glyf", "glyf"]))).toBeNull();
  });
});
