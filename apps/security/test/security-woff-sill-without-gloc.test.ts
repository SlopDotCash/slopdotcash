// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'Sill' — Graphite Language Table and
// 'Gloc' — Graphite Glyph Location Table tables): a WOFF file wraps an OpenType font, and the 'Sill' table (Graphite Language Table) records the language-specific feature settings that select Graphite shaping behaviour for glyphs, and the 'Gloc' table (Graphite Glyph Location Table) locates the glyph attribute data for those glyphs, so 'Sill' is meaningful only alongside 'Gloc'.
// A WOFF directory with 'Sill' but no 'Gloc' supplies language-specific shaping settings for a font with no 'Gloc' table locating the glyph attributes they apply to, so it is not a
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

describe("scanner WOFF Sill without Gloc (WOFF wraps OpenType; OpenType Sill/Gloc spec: Sill is meaningful only alongside Gloc) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose Sill table has its Gloc table", () => {
    expect(wellFormedImage("a.woff", woff(["Gloc", "Sill"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Sill", "Gloc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "Gloc", "Sill"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF Sill table with no Gloc table", () => {
    expect(wellFormedImage("a.woff", woff(["Sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "Sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Sill", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "Sill"]))).toBeNull();
  });
  it("rejects a Sill with no Gloc whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Sill", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Sill", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Sill", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate Sill and Gloc tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["Sill", "Sill", "Gloc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Gloc", "Sill", "Sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Gloc", "Gloc", "Sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Sill", "Gloc", "Gloc"]))).toBeNull();
  });
});
