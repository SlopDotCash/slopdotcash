// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'vhea' — Vertical Header Table and
// 'head' — Font Header Table tables): a WOFF file wraps an OpenType font, and the 'vhea' table (Vertical Header Table) specifies metrics for vertical text layout for the font, such as the typographic ascender, descender, and line gap for vertical layout and the maximum advance height, and the 'head' table (Font Header Table) records global font information such as unitsPerEm, the font bounding box, and macStyle, so 'vhea' is meaningful only alongside 'head'.
// A WOFF directory with 'vhea' but no 'head' supplies vertical-layout header metrics for a font with no 'head' table recording its global font information, so it is not a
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

describe("scanner WOFF vhea without head (WOFF wraps OpenType; OpenType vhea/head spec: vhea is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose vhea table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "vhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["vhea", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "vhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF vhea table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["vhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vhea", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "vhea"]))).toBeNull();
  });
  it("rejects a vhea with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["vhea", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["vhea", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["vhea", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate vhea and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["vhea", "vhea", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "vhea", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vhea", "head", "head"]))).toBeNull();
  });
});
