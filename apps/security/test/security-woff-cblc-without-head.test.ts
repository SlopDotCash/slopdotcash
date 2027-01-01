// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'CBLC' — Color Bitmap Location Table and
// 'head' — Font Header Table tables): a WOFF file wraps an OpenType font, and the 'CBLC' table (Color Bitmap Location Table) indexes the color bitmaps of the font, recording for each bitmap size the index subtables that locate the corresponding color bitmap data for ranges of glyphs, and the 'head' table (Font Header Table) records global font information such as unitsPerEm, the font bounding box, and macStyle, so 'CBLC' is meaningful only alongside 'head'.
// A WOFF directory with 'CBLC' but no 'head' supplies an index of color bitmaps for a font with no 'head' table recording its global font information, so it is not a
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

describe("scanner WOFF CBLC without head (WOFF wraps OpenType; OpenType CBLC/head spec: CBLC is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose CBLC table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "CBLC"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CBLC", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "CBLC"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF CBLC table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["CBLC"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "CBLC"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CBLC", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "CBLC"]))).toBeNull();
  });
  it("rejects a CBLC with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["CBLC", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["CBLC", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["CBLC", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate CBLC and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["CBLC", "CBLC", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "CBLC", "CBLC"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "CBLC"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CBLC", "head", "head"]))).toBeNull();
  });
});
