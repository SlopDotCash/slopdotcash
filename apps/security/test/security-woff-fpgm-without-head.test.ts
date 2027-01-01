// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'fpgm' — Font Program Table and
// 'head' — Font Header Table tables): a WOFF file wraps an OpenType font, and the 'fpgm' table (Font Program Table) specifies the font program for the font, the TrueType instructions executed when the font is first used to define functions and initialize the instruction execution state for glyph rendering, and the 'head' table (Font Header Table) records global font information such as unitsPerEm, the font bounding box, and macStyle, so 'fpgm' is meaningful only alongside 'head'.
// A WOFF directory with 'fpgm' but no 'head' supplies a TrueType font program for a font with no 'head' table recording its global font information, so it is not a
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

describe("scanner WOFF fpgm without head (WOFF wraps OpenType; OpenType fpgm/head spec: fpgm is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose fpgm table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "fpgm"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["fpgm", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "fpgm"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF fpgm table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fpgm", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "fpgm"]))).toBeNull();
  });
  it("rejects a fpgm with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fpgm", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fpgm", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fpgm", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate fpgm and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["fpgm", "fpgm", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "fpgm", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fpgm", "head", "head"]))).toBeNull();
  });
});
