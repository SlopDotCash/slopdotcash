// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'bsln' — Baseline Table and
// 'head' — Font Header Table tables): a WOFF file wraps an OpenType font, and the 'bsln' table (Baseline Table) specifies baseline positions for the glyphs of the font, such as the hanging and ideographic baselines used to align glyphs of different scripts during text layout, and the 'head' table (Font Header Table) records global font information such as unitsPerEm, the font bounding box, and macStyle, so 'bsln' is meaningful only alongside 'head'.
// A WOFF directory with 'bsln' but no 'head' supplies glyph baseline-position layout data for a font with no 'head' table recording its global font information, so it is not a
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

describe("scanner WOFF bsln without head (WOFF wraps OpenType; OpenType bsln/head spec: bsln is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose bsln table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "bsln"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["bsln", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "bsln"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF bsln table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["bsln"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "bsln"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bsln", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "bsln"]))).toBeNull();
  });
  it("rejects a bsln with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["bsln", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["bsln", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["bsln", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate bsln and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["bsln", "bsln", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "bsln", "bsln"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "bsln"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["bsln", "head", "head"]))).toBeNull();
  });
});
