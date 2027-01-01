// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'gcid' — Glyph-to-CID Mapping Table and
// 'head' — Font Header Table tables): a WOFF file wraps an OpenType font, and the 'gcid' table (Glyph-to-CID Mapping Table) records the mapping between glyphs of the font and CID values, and the 'head' table (Font Header Table) records global font information such as unitsPerEm, the font bounding box, and macStyle, so 'gcid' is meaningful only alongside 'head'.
// A WOFF directory with 'gcid' but no 'head' supplies a glyph-to-CID mapping for a font with no 'head' table recording its global font information, so it is not a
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

describe("scanner WOFF gcid without head (WOFF wraps OpenType; OpenType gcid/head spec: gcid is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose gcid table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "gcid"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["gcid", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "gcid"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF gcid table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["gcid"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "gcid"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gcid", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "gcid"]))).toBeNull();
  });
  it("rejects a gcid with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["gcid", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["gcid", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["gcid", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate gcid and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["gcid", "gcid", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "gcid", "gcid"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "gcid"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gcid", "head", "head"]))).toBeNull();
  });
});
