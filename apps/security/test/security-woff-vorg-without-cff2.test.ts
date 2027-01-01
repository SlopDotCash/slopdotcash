// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'VORG' — Vertical Origin Table and
// 'CFF2' — Compact Font Format 2 Table tables): a WOFF file wraps an OpenType font, and the 'VORG' table (Vertical Origin Table) provides the vertical origin y-coordinate for glyphs whose outlines are described by the 'CFF2' table (Compact Font Format 2 Table), so 'VORG' vertical origins are meaningful only alongside 'CFF2'.
// A WOFF directory with 'VORG' but no 'CFF2' supplies vertical origin coordinates for a font with no 'CFF2' table describing any glyph outlines for those origins to apply to, so it is not a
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

describe("scanner WOFF VORG without CFF2 (WOFF wraps OpenType; OpenType VORG/CFF2 spec: VORG is meaningful only alongside CFF2) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose VORG table has its CFF2 table", () => {
    expect(wellFormedImage("a.woff", woff(["CFF2", "VORG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["VORG", "CFF2"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "CFF2", "VORG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF VORG table with no CFF2 table", () => {
    expect(wellFormedImage("a.woff", woff(["VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VORG", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "VORG"]))).toBeNull();
  });
  it("rejects a VORG with no CFF2 whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VORG", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VORG", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VORG", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate VORG and CFF2 tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["VORG", "VORG", "CFF2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF2", "VORG", "VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF2", "CFF2", "VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VORG", "CFF2", "CFF2"]))).toBeNull();
  });
});
