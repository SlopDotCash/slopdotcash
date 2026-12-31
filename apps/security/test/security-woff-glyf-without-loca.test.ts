// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF - Web Open Font Format; OpenType 'glyf' and
// 'loca' tables): a WOFF file wraps an OpenType font, and the 'glyf' table (Glyph Data) holds the glyph outlines whose offsets and lengths are indexed by the 'loca' table (Index to Location), so 'glyf' is meaningful only alongside 'loca'. A WOFF directory with 'glyf' but no 'loca' states glyph outlines that nothing can locate. A WOFF
// directory with 'glyf' but no 'loca' is not a complete font.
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

describe("scanner WOFF glyf without loca (WOFF wraps OpenType; OpenType glyf/loca spec: glyf is meaningful only alongside loca) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose glyf table has its loca table", () => {
    expect(wellFormedImage("a.woff", woff(["loca", "glyf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["glyf", "loca"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "loca", "glyf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF glyf table with no loca table", () => {
    expect(wellFormedImage("a.woff", woff(["glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "glyf"]))).toBeNull();
  });
  it("rejects a glyf with no loca whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["glyf", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["glyf", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["glyf", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate glyf and loca tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["glyf", "glyf", "loca"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["loca", "glyf", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["loca", "loca", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "loca", "loca"]))).toBeNull();
  });
});
