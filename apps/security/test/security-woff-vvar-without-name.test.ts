// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'vvar' — Vertical Metrics Variation Table and
// 'name' — Naming Table tables): a WOFF file wraps an OpenType font, and the 'vvar' table (Vertical Metrics Variation Table) records the vertical metrics variation deltas that adjust advance heights of the font across variation space, and the 'name' table (Naming Table) records the naming strings that identify that font, so 'vvar' is meaningful only alongside 'name'.
// A WOFF directory with 'vvar' but no 'name' supplies vertical metrics variation deltas for a font with no 'name' table identifying the font whose advance heights they adjust, so it is not a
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

describe("scanner WOFF vvar without name (WOFF wraps OpenType; OpenType vvar/name spec: vvar is meaningful only alongside name) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose vvar table has its name table", () => {
    expect(wellFormedImage("a.woff", woff(["name", "vvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["vvar", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "name", "vvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF vvar table with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["vvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "vvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vvar", "maxp", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "vvar"]))).toBeNull();
  });
  it("rejects a vvar with no name whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["vvar", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["vvar", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["vvar", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate vvar and name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["vvar", "vvar", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "vvar", "vvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "vvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vvar", "name", "name"]))).toBeNull();
  });
});
