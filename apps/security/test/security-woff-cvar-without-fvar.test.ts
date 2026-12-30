// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'cvar' — CVT Variations and
// 'fvar' — Font Variations tables): a WOFF file wraps an OpenType font, and the 'cvar' table (CVT Variations) holds tuple variation data that adjusts 'cvt ' control values along the font's variation axes, and those axes are declared by the 'fvar' table (Font Variations), so 'cvar' is meaningful only alongside 'fvar'.
// A WOFF directory with 'cvar' but no 'fvar' states control-value variation for variation axes that do not exist, so it is not a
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

describe("scanner WOFF cvar without fvar (WOFF wraps OpenType; OpenType cvar/fvar spec: cvar is meaningful only alongside fvar) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose cvar table has its fvar table", () => {
    expect(wellFormedImage("a.woff", woff(["fvar", "cvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cvar", "fvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "fvar", "cvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF cvar table with no fvar table", () => {
    expect(wellFormedImage("a.woff", woff(["cvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "cvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cvar", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "cvar"]))).toBeNull();
  });
  it("rejects an cvar with no fvar whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["cvar", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["cvar", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["cvar", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate cvar and fvar tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["cvar", "cvar", "fvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fvar", "cvar", "cvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fvar", "fvar", "cvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cvar", "fvar", "fvar"]))).toBeNull();
  });
});
