// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'Gloc' — Glyph Location and
// 'Glat' — Glyph Attributes tables): a WOFF file wraps an OpenType font, and the 'Gloc' table (Glyph Location) gives the locations of each glyph's attribute data within the 'Glat' table (Glyph Attributes), indexing into 'Glat' by glyph, so 'Gloc' is meaningful only alongside 'Glat'.
// A WOFF directory with 'Gloc' but no 'Glat' gives locations of glyph attribute data in a table that does not exist, so it is not a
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

describe("scanner WOFF Gloc without Glat (WOFF wraps OpenType; OpenType Gloc/Glat spec: Gloc is meaningful only alongside Glat) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose Gloc table has its Glat table", () => {
    expect(wellFormedImage("a.woff", woff(["Glat", "Gloc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Gloc", "Glat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "Glat", "Gloc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Glat", "head"]))).toBe("woff");
  });
  it("rejects a WOFF Gloc table with no Glat table", () => {
    expect(wellFormedImage("a.woff", woff(["Gloc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "Gloc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Gloc", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "Gloc"]))).toBeNull();
  });
  it("rejects a Gloc with no Glat whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Gloc", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Gloc", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Gloc", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate Gloc and Glat tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["Gloc", "Gloc", "Glat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Glat", "Gloc", "Gloc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Glat", "Glat", "Gloc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Gloc", "Glat", "Glat"]))).toBeNull();
  });
});
