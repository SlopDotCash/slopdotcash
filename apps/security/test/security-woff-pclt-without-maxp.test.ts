// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'PCLT' — PCL 5 Table and
// 'maxp' — Maximum Profile Table tables): a WOFF file wraps an OpenType font, and the 'PCLT' table (PCL 5 Table) identifies the font to PCL printers by its typeface and character complement over the font glyph set, and the 'maxp' table (Maximum Profile Table) records the glyph count bounding that glyph set, so 'PCLT' is meaningful only alongside 'maxp'.
// A WOFF directory with 'PCLT' but no 'maxp' supplies PCL printer identification over a glyph set for a font with no 'maxp' table holding the glyph count bounding that set, so it is not a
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

describe("scanner WOFF PCLT without maxp (WOFF wraps OpenType; OpenType PCLT/maxp spec: PCLT is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose PCLT table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "PCLT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["PCLT", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "PCLT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "name"]))).toBe("woff");
  });
  it("rejects a WOFF PCLT table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["PCLT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "PCLT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["PCLT", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "PCLT"]))).toBeNull();
  });
  it("rejects a PCLT with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["PCLT", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["PCLT", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["PCLT", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate PCLT and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["PCLT", "PCLT", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "PCLT", "PCLT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "PCLT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["PCLT", "maxp", "maxp"]))).toBeNull();
  });
});
