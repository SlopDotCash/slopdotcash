// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'BASE' — Baseline and
// 'GSUB' — Glyph Substitution tables): a WOFF file wraps an OpenType font, and the 'BASE' table (Baseline) holds baseline alignment data for the scripts and language systems whose glyph substitution features are defined in the 'GSUB' table (Glyph Substitution), so 'BASE' is meaningful only alongside 'GSUB'.
// A WOFF directory with 'BASE' but no 'GSUB' aligns baselines for substitution features that are defined nowhere, so it is not a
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

describe("scanner WOFF BASE without GSUB (WOFF wraps OpenType; OpenType BASE/GSUB spec: BASE is meaningful only alongside GSUB) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose BASE table has its GSUB table", () => {
    expect(wellFormedImage("a.woff", woff(["GSUB", "BASE"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["BASE", "GSUB"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "GSUB", "BASE"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF BASE table with no GSUB table", () => {
    expect(wellFormedImage("a.woff", woff(["BASE"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "BASE"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["BASE", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "BASE"]))).toBeNull();
  });
  it("rejects a BASE with no GSUB whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["BASE", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["BASE", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["BASE", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate BASE and GSUB tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["BASE", "BASE", "GSUB"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GSUB", "BASE", "BASE"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["GSUB", "GSUB", "BASE"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["BASE", "GSUB", "GSUB"]))).toBeNull();
  });
});
