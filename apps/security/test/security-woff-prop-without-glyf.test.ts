// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'prop' — Glyph Properties and
// 'glyf' — Glyph Data tables): a WOFF file wraps an OpenType font, and the 'prop' table (Glyph Properties) stores properties indexed by glyph, such as whether each glyph is a hanging glyph or a vertical substitute, and those glyphs are the TrueType outlines stored in the 'glyf' table (Glyph Data), so 'prop' is meaningful only alongside 'glyf'.
// A WOFF directory with 'prop' but no 'glyf' gives glyph properties for glyphs that are not there, so it is not a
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

describe("scanner WOFF prop without glyf (WOFF wraps OpenType; OpenType prop/glyf spec: prop is meaningful only alongside glyf) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose prop table has its glyf table", () => {
    expect(wellFormedImage("a.woff", woff(["glyf", "prop"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["prop", "glyf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "glyf", "prop"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF prop table with no glyf table", () => {
    expect(wellFormedImage("a.woff", woff(["prop"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "prop"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prop", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "prop"]))).toBeNull();
  });
  it("rejects a prop with no glyf whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["prop", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["prop", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["prop", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate prop and glyf tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["prop", "prop", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "prop", "prop"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "glyf", "prop"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prop", "glyf", "glyf"]))).toBeNull();
  });
});
