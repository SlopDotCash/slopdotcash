// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'sill' — Graphite Language List and
// 'glyf' — Glyph Data tables): a WOFF file wraps an OpenType font, and the 'sill' table (Graphite Language List) gives Graphite language and feature settings applied when laying out glyphs identified by glyphID, and those glyphs are the glyph descriptions in the 'glyf' table (Glyph Data), so 'sill' is meaningful only alongside 'glyf'.
// A WOFF directory with 'sill' but no 'glyf' sets Graphite layout for glyphs that have no glyph descriptions anywhere, so it is not a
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

describe("scanner WOFF sill without glyf (WOFF wraps OpenType; OpenType sill/glyf spec: sill is meaningful only alongside glyf) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose sill table has its glyf table", () => {
    expect(wellFormedImage("a.woff", woff(["glyf", "sill"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["sill", "glyf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "glyf", "sill"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF sill table with no glyf table", () => {
    expect(wellFormedImage("a.woff", woff(["sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["sill", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "sill"]))).toBeNull();
  });
  it("rejects a sill with no glyf whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["sill", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["sill", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["sill", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate sill and glyf tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["sill", "sill", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "sill", "sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "glyf", "sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["sill", "glyf", "glyf"]))).toBeNull();
  });
});
