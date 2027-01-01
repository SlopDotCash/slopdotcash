// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'bdat' — Bitmap Data Table and
// 'bhed' — Bitmap Font Header Table tables): a WOFF file wraps an OpenType font, and the 'bdat' table (Bitmap Data Table) contains the bitmap glyph data for a bitmap font, and the 'bhed' table (Bitmap Font Header Table) is the bitmap font header carrying the font-wide metrics and version that describe that bitmap data, so 'bdat' is meaningful only alongside 'bhed'.
// A WOFF directory with 'bdat' but no 'bhed' supplies bitmap glyph data for a font with no 'bhed' table carrying the bitmap font header describing it, so it is not a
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

describe("scanner WOFF bdat without bhed (WOFF wraps OpenType; OpenType bdat/bhed spec: bdat is meaningful only alongside bhed) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose bdat table has its bhed table", () => {
    expect(wellFormedImage("a.woff", woff(["bhed", "bdat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["bdat", "bhed"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "bhed", "bdat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF bdat table with no bhed table", () => {
    expect(wellFormedImage("a.woff", woff(["bdat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "bdat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bdat", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "bdat"]))).toBeNull();
  });
  it("rejects a bdat with no bhed whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["bdat", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["bdat", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["bdat", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate bdat and bhed tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["bdat", "bdat", "bhed"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bhed", "bdat", "bdat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bhed", "bhed", "bdat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bdat", "bhed", "bhed"]))).toBeNull();
  });
});
