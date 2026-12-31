// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'bdat' — Bitmap Data and
// 'hhea' — Horizontal Header tables): a WOFF file wraps an OpenType font, and the 'bdat' table (Bitmap Data) holds the bitmap data that renders the bitmap glyph strikes in the font, and the 'hhea' table (Horizontal Header) records the horizontal layout metrics for the font those strikes belong to, so 'bdat' is meaningful only alongside 'hhea'.
// A WOFF directory with 'bdat' but no 'hhea' supplies bitmap data for a font with no 'hhea' table recording its horizontal layout metrics, so it is not a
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
  const name = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(pairs.length), ...u16(0)];
  return new Uint8Array([...name, ...new Array<number>(44 - name.length).fill(0), ...entries, ...data]);
};
const woff = (tags: ReadonlyArray<string>): Uint8Array => woffSized(tags.map((tag) => [tag, [0, 0, 0, 0]] as const));

describe("scanner WOFF bdat without hhea (WOFF wraps OpenType; OpenType bdat/hhea spec: bdat is meaningful only alongside hhea) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose bdat table has its hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["hhea", "bdat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["bdat", "hhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "hhea", "bdat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF bdat table with no hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["bdat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "bdat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bdat", "head", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "bdat"]))).toBeNull();
  });
  it("rejects a bdat with no hhea whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["bdat", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["bdat", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["bdat", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate bdat and hhea tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["bdat", "bdat", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "bdat", "bdat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "hhea", "bdat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bdat", "hhea", "hhea"]))).toBeNull();
  });
});
