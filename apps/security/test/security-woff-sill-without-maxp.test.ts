// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'sill' — Graphite Language List and
// 'maxp' — Maximum Profile tables): a WOFF file wraps an OpenType font, and the 'sill' table (Graphite Language List) gives Graphite language and feature settings applied when laying out glyphs identified by glyphID, and those glyph IDs range over the glyph count given by numGlyphs in the 'maxp' table (Maximum Profile), so 'sill' is meaningful only alongside 'maxp'.
// A WOFF directory with 'sill' but no 'maxp' sets Graphite layout for glyph IDs into a glyph set that is counted nowhere, so it is not a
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

describe("scanner WOFF sill without maxp (WOFF wraps OpenType; OpenType sill/maxp spec: sill is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose sill table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "sill"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["sill", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "sill"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF sill table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["sill", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "sill"]))).toBeNull();
  });
  it("rejects a sill with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["sill", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["sill", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["sill", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate sill and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["sill", "sill", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "sill", "sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["sill", "maxp", "maxp"]))).toBeNull();
  });
});
