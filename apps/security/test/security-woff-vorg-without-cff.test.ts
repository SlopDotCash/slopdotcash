// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'VORG' — Vertical Origin and
// 'CFF ' — Compact Font Format tables): a WOFF file wraps an OpenType font, and the 'VORG' table (Vertical Origin) specifies the y-coordinate of the vertical origin for glyphs in a CFF-flavored font, and it is present only in fonts whose outlines are stored in the 'CFF ' table (Compact Font Format), so 'VORG' is meaningful only alongside 'CFF '.
// A WOFF directory with 'VORG' but no 'CFF ' gives vertical origins for CFF glyphs that are not there, so it is not a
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

describe("scanner WOFF VORG without CFF (WOFF wraps OpenType; OpenType VORG/CFF spec: VORG is meaningful only alongside CFF) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose VORG table has its CFF table", () => {
    expect(wellFormedImage("a.woff", woff(["CFF ", "VORG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["VORG", "CFF "]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "CFF ", "VORG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF VORG table with no CFF table", () => {
    expect(wellFormedImage("a.woff", woff(["VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VORG", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "VORG"]))).toBeNull();
  });
  it("rejects a VORG with no CFF whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["VORG", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["VORG", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["VORG", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate VORG and CFF tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["VORG", "VORG", "CFF "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "VORG", "VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "CFF ", "VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VORG", "CFF ", "CFF "]))).toBeNull();
  });
});
