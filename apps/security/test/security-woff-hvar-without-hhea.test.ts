// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'HVAR' — Horizontal Metrics Variations and
// 'hhea' — Horizontal Header tables): a WOFF file wraps an OpenType font, and the 'HVAR' table (Horizontal Metrics Variations) holds variation data for the horizontal advance widths whose default horizontal metrics are framed by the 'hhea' table (Horizontal Header), so 'HVAR' is meaningful only alongside 'hhea'.
// A WOFF directory with 'HVAR' but no 'hhea' varies horizontal metrics whose default header is defined nowhere, so it is not a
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

describe("scanner WOFF HVAR without hhea (WOFF wraps OpenType; OpenType HVAR/hhea spec: HVAR is meaningful only alongside hhea) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose HVAR table has its hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["hhea", "HVAR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["HVAR", "hhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "hhea", "HVAR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF HVAR table with no hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["HVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "HVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["HVAR", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "HVAR"]))).toBeNull();
  });
  it("rejects a HVAR with no hhea whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["HVAR", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["HVAR", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["HVAR", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate HVAR and hhea tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["HVAR", "HVAR", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "HVAR", "HVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "hhea", "HVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["HVAR", "hhea", "hhea"]))).toBeNull();
  });
});
