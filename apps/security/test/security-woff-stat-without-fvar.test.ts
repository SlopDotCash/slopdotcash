// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'STAT' — Style Attributes Table and
// 'fvar' — Font Variations Table tables): a WOFF file wraps an OpenType font, and the 'STAT' table (Style Attributes Table) records style attributes and axis-value records for the font's design axes, and the 'fvar' table (Font Variations Table) defines those variation axes and named instances, so 'STAT' axis-value data is meaningful only alongside 'fvar'.
// A WOFF directory with 'STAT' but no 'fvar' supplies style-attribute axis-value data for a font with no 'fvar' table defining any variation axes, so it is not a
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

describe("scanner WOFF STAT without fvar (WOFF wraps OpenType; OpenType STAT/fvar spec: STAT is meaningful only alongside fvar) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose STAT table has its fvar table", () => {
    expect(wellFormedImage("a.woff", woff(["fvar", "STAT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["STAT", "fvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "fvar", "STAT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF STAT table with no fvar table", () => {
    expect(wellFormedImage("a.woff", woff(["STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "STAT"]))).toBeNull();
  });
  it("rejects a STAT with no fvar whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["STAT", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["STAT", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["STAT", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate STAT and fvar tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["STAT", "STAT", "fvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fvar", "STAT", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fvar", "fvar", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "fvar", "fvar"]))).toBeNull();
  });
});
