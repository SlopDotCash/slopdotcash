// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'BASE' — Baseline Table and
// 'GDEF' — Glyph Definition Table tables): a WOFF file wraps an OpenType font, and the 'BASE' table (Baseline Table) contains the baseline coordinates and minimum and maximum extents used to align glyphs of different scripts and sizes in horizontal and vertical layout, and the 'GDEF' table (Glyph Definition Table) defines the glyph classes and attachment points of the glyphs being aligned on those baselines, so 'BASE' is meaningful only alongside 'GDEF'.
// A WOFF directory with 'BASE' but no 'GDEF' supplies baseline alignment information for a font with no 'GDEF' table defining any glyph classes or attachment points for the glyphs being aligned, so it is not a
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

describe("scanner WOFF BASE without GDEF (WOFF wraps OpenType; OpenType BASE/GDEF spec: BASE is meaningful only alongside GDEF) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose BASE table has its GDEF table", () => {
    expect(wellFormedImage("a.woff", woff(["GDEF", "BASE"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["BASE", "GDEF"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "GDEF", "BASE"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF BASE table with no GDEF table", () => {
    expect(wellFormedImage("a.woff", woff(["BASE"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "BASE"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["BASE", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "BASE"]))).toBeNull();
  });
  it("rejects a BASE with no GDEF whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["BASE", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["BASE", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["BASE", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate BASE and GDEF tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["BASE", "BASE", "GDEF"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GDEF", "BASE", "BASE"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GDEF", "GDEF", "BASE"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["BASE", "GDEF", "GDEF"]))).toBeNull();
  });
});
