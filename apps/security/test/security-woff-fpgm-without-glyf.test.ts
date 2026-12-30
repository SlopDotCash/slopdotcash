// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'fpgm' — Font Program and
// 'glyf' — Glyph Data tables): a WOFF file wraps an OpenType font, and the 'fpgm' table (Font Program) holds TrueType instructions executed once when the font is first used, defining functions that the per-glyph instructions stored in the 'glyf' table (Glyph Data) call, so 'fpgm' is meaningful only alongside 'glyf'.
// A WOFF directory with 'fpgm' but no 'glyf' defines hinting functions for glyph instructions that are not there, so it is not a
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

describe("scanner WOFF fpgm without glyf (WOFF wraps OpenType; OpenType fpgm/glyf spec: fpgm is meaningful only alongside glyf) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose fpgm table has its glyf table", () => {
    expect(wellFormedImage("a.woff", woff(["glyf", "fpgm"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["fpgm", "glyf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "glyf", "fpgm"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF fpgm table with no glyf table", () => {
    expect(wellFormedImage("a.woff", woff(["fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fpgm", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "fpgm"]))).toBeNull();
  });
  it("rejects a fpgm with no glyf whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["fpgm", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["fpgm", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["fpgm", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate fpgm and glyf tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["fpgm", "fpgm", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "fpgm", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "glyf", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fpgm", "glyf", "glyf"]))).toBeNull();
  });
});
