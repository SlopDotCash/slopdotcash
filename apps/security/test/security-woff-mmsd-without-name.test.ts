// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'MMSD' — Multiple Master Supplemental Data Table and
// 'name' — Naming Table tables): a WOFF file wraps an OpenType font, and the 'MMSD' table (Multiple Master Supplemental Data Table) records supplemental multiple master data for the font, and the 'name' table (Naming Table) records the naming strings that identify that font, so 'MMSD' is meaningful only alongside 'name'.
// A WOFF directory with 'MMSD' but no 'name' supplies supplemental multiple master data for a font with no 'name' table identifying the font it supplements, so it is not a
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

describe("scanner WOFF MMSD without name (WOFF wraps OpenType; OpenType MMSD/name spec: MMSD is meaningful only alongside name) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose MMSD table has its name table", () => {
    expect(wellFormedImage("a.woff", woff(["name", "MMSD"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["MMSD", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "name", "MMSD"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF MMSD table with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["MMSD"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "MMSD"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MMSD", "maxp", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "MMSD"]))).toBeNull();
  });
  it("rejects a MMSD with no name whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MMSD", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MMSD", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MMSD", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate MMSD and name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["MMSD", "MMSD", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "MMSD", "MMSD"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "MMSD"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MMSD", "name", "name"]))).toBeNull();
  });
});
