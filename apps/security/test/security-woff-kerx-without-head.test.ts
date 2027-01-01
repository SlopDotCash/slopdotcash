// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'kerx' — Kerning Extension Table and
// 'head' — Font Header Table tables): a WOFF file wraps an OpenType font, and the 'kerx' table (Kerning Extension Table) records additional kerning information for the font's glyphs beyond the 'kern' table, and the 'head' table (Font Header Table) records global font information such as unitsPerEm, the font bounding box, and macStyle, so 'kerx' is meaningful only alongside 'head'.
// A WOFF directory with 'kerx' but no 'head' supplies extended kerning information for a font with no 'head' table recording its global font information, so it is not a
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

describe("scanner WOFF kerx without head (WOFF wraps OpenType; OpenType kerx/head spec: kerx is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose kerx table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "kerx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["kerx", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "kerx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF kerx table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["kerx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "kerx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["kerx", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "kerx"]))).toBeNull();
  });
  it("rejects a kerx with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["kerx", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["kerx", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["kerx", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate kerx and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["kerx", "kerx", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "kerx", "kerx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "kerx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["kerx", "head", "head"]))).toBeNull();
  });
});
