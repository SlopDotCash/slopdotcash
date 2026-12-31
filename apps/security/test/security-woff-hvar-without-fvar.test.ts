// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'HVAR' and
// 'fvar' tables): a WOFF file wraps an OpenType font, and the 'HVAR' table (Horizontal Metrics Variations) holds variation deltas for horizontal metrics across the variation space that the 'fvar' table (Font Variations) defines, so 'HVAR' is meaningful only alongside 'fvar'. A WOFF directory with 'HVAR' but no 'fvar' states horizontal-metric variation deltas for a variation space that does not exist. A WOFF
// directory with 'HVAR' but no 'fvar' is not a complete font.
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

describe("scanner WOFF HVAR without fvar (WOFF wraps OpenType; OpenType HVAR/fvar spec: HVAR is meaningful only alongside fvar) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose HVAR table has its fvar table", () => {
    expect(wellFormedImage("a.woff", woff(["fvar", "HVAR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["HVAR", "fvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "fvar", "HVAR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF HVAR table with no fvar table", () => {
    expect(wellFormedImage("a.woff", woff(["HVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "HVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["HVAR", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "HVAR"]))).toBeNull();
  });
  it("rejects a HVAR with no fvar whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["HVAR", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["HVAR", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["HVAR", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate HVAR and fvar tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["HVAR", "HVAR", "fvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fvar", "HVAR", "HVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fvar", "fvar", "HVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["HVAR", "fvar", "fvar"]))).toBeNull();
  });
});
