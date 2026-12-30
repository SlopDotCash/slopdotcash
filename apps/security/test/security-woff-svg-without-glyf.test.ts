// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'SVG ' — SVG Glyphs and
// 'glyf' — Glyph Data tables): a WOFF file wraps an OpenType font, and the 'SVG ' table (SVG Glyphs) provides SVG descriptions for glyphs identified by glyph ID, and those glyphs are the outlines in the 'glyf' table (Glyph Data), so 'SVG ' is meaningful only alongside 'glyf'.
// A WOFF directory with 'SVG ' but no 'glyf' describes glyphs that do not exist, so it is not a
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

describe("scanner WOFF SVG without glyf (WOFF wraps OpenType; OpenType SVG /glyf spec: SVG is meaningful only alongside glyf) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose SVG table has its glyf table", () => {
    expect(wellFormedImage("a.woff", woff(["glyf", "SVG "]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["SVG ", "glyf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "glyf", "SVG "]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["glyf", "head"]))).toBe("woff");
  });
  it("rejects a WOFF SVG table with no glyf table", () => {
    expect(wellFormedImage("a.woff", woff(["SVG "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "SVG "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["SVG ", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "SVG "]))).toBeNull();
  });
  it("rejects a SVG with no glyf whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["SVG ", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["SVG ", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["SVG ", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate SVG and glyf tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["SVG ", "SVG ", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "SVG ", "SVG "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "glyf", "SVG "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["SVG ", "glyf", "glyf"]))).toBeNull();
  });
});
