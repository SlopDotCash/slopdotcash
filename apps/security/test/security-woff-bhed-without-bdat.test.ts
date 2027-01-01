// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'bhed' — Bitmap Font Header Table and
// 'bdat' — Bitmap Data Table tables): a WOFF file wraps an OpenType font, and the 'bhed' table (Bitmap Font Header Table) is the header of an embedded bitmap font, recording the bitmap font's properties, and the 'bdat' table (Bitmap Data Table) holds the actual bitmap glyph data that header describes, so 'bhed' is meaningful only alongside 'bdat'.
// A WOFF directory with 'bhed' but no 'bdat' supplies a bitmap font header for a font with no 'bdat' table holding the bitmap glyph data it describes, so it is not a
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

describe("scanner WOFF bhed without bdat (WOFF wraps OpenType; OpenType bhed/bdat spec: bhed is meaningful only alongside bdat) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose bhed table has its bdat table", () => {
    expect(wellFormedImage("a.woff", woff(["bdat", "bhed"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["bhed", "bdat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "bdat", "bhed"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF bhed table with no bdat table", () => {
    expect(wellFormedImage("a.woff", woff(["bhed"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "bhed"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bhed", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "bhed"]))).toBeNull();
  });
  it("rejects a bhed with no bdat whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["bhed", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["bhed", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["bhed", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate bhed and bdat tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["bhed", "bhed", "bdat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bdat", "bhed", "bhed"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bdat", "bdat", "bhed"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bhed", "bdat", "bdat"]))).toBeNull();
  });
});
