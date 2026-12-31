// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'head' — Font Header and
// 'maxp' — Maximum Profile tables): a WOFF file wraps an OpenType font, and the 'head' table (Font Header) records global information about the font and its glyphs, and the 'maxp' table (Maximum Profile) establishes the number of glyphs in the font, so 'head' is meaningful only alongside 'maxp'.
// A WOFF directory with 'head' but no 'maxp' supplies a font header for a glyph set whose size no 'maxp' table establishes, so it is not a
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

describe("scanner WOFF head without maxp (WOFF wraps OpenType; OpenType head/maxp spec: head is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose head table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "name"]))).toBe("woff");
  });
  it("rejects a WOFF head table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "cmap", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "head"]))).toBeNull();
  });
  it("rejects a head with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["cmap", [0, 0, 0, 0]], ["head", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["cmap", [0, 0, 0, 0]], ["head", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["cmap", [0, 0, 0, 0]], ["head", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate head and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["head", "head", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "maxp"]))).toBeNull();
  });
});
