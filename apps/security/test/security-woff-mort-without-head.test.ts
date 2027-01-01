// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'mort' — Glyph Metamorphosis Table and
// 'head' — Font Header Table tables): a WOFF file wraps an OpenType font, and the 'mort' table (Glyph Metamorphosis Table) specifies glyph metamorphosis for the font, such as ligature formation, contextual glyph substitution, and glyph rearrangement during text layout, and the 'head' table (Font Header Table) records global font information such as unitsPerEm, the font bounding box, and macStyle, so 'mort' is meaningful only alongside 'head'.
// A WOFF directory with 'mort' but no 'head' supplies glyph-metamorphosis layout rules for a font with no 'head' table recording its global font information, so it is not a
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

describe("scanner WOFF mort without head (WOFF wraps OpenType; OpenType mort/head spec: mort is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose mort table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "mort"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["mort", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "mort"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF mort table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["mort"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "mort"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["mort", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "mort"]))).toBeNull();
  });
  it("rejects a mort with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["mort", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["mort", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["mort", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate mort and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["mort", "mort", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "mort", "mort"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "mort"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["mort", "head", "head"]))).toBeNull();
  });
});
