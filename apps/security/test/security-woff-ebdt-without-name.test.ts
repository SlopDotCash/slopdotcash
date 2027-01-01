// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'EBDT' — Embedded Bitmap Data Table and
// 'name' — Naming Table tables): a WOFF file wraps an OpenType font, and the 'EBDT' table (Embedded Bitmap Data Table) records embedded bitmap data for glyphs of the font, and the 'name' table (Naming Table) supplies the name strings identifying that font, so 'EBDT' is meaningful only alongside 'name'.
// A WOFF directory with 'EBDT' but no 'name' supplies embedded bitmap glyph data for a font with no 'name' table holding the name strings identifying that font, so it is not a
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

describe("scanner WOFF EBDT without name (WOFF wraps OpenType; OpenType EBDT/name spec: EBDT is meaningful only alongside name) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose EBDT table has its name table", () => {
    expect(wellFormedImage("a.woff", woff(["name", "EBDT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["EBDT", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name", "EBDT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF EBDT table with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBDT", "head", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "EBDT"]))).toBeNull();
  });
  it("rejects a EBDT with no name whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBDT", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBDT", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBDT", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate EBDT and name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["EBDT", "EBDT", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "EBDT", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBDT", "name", "name"]))).toBeNull();
  });
});
