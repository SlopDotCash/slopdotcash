// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'MERG' — Merge Table and
// 'GSUB' — Glyph Substitution Table tables): a WOFF file wraps an OpenType font, and the 'MERG' table (Merge Table) defines which glyphs merge during text shaping, and the 'GSUB' table (Glyph Substitution Table) provides the glyph substitutions that shaping applies to the glyphs those merge definitions group, so 'MERG' merge definitions are meaningful only alongside 'GSUB'.
// A WOFF directory with 'MERG' but no 'GSUB' defines glyph merging for a font with no 'GSUB' table whose substitutions could shape the merged glyphs, so it is not a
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

describe("scanner WOFF MERG without GSUB (WOFF wraps OpenType; OpenType MERG/GSUB spec: MERG is meaningful only alongside GSUB) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose MERG table has its GSUB table", () => {
    expect(wellFormedImage("a.woff", woff(["GSUB", "MERG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["MERG", "GSUB"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "GSUB", "MERG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF MERG table with no GSUB table", () => {
    expect(wellFormedImage("a.woff", woff(["MERG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "MERG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MERG", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "MERG"]))).toBeNull();
  });
  it("rejects a MERG with no GSUB whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MERG", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MERG", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MERG", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate MERG and GSUB tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["MERG", "MERG", "GSUB"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GSUB", "MERG", "MERG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GSUB", "GSUB", "MERG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MERG", "GSUB", "GSUB"]))).toBeNull();
  });
});
