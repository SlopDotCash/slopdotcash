// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'CPAL' — Color Palette and
// 'COLR' — Color tables): a WOFF file wraps an OpenType font, and the 'CPAL' table (Color Palette) holds the color palettes that color glyphs reference by palette index, and those color glyphs are defined by the 'COLR' table (Color), so 'CPAL' is meaningful only alongside 'COLR'.
// A WOFF directory with 'CPAL' but no 'COLR' states palettes that no glyph references, so it is not a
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

describe("scanner WOFF CPAL without COLR (WOFF wraps OpenType; OpenType CPAL/COLR spec: CPAL is meaningful only alongside COLR) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose CPAL table has its COLR table", () => {
    expect(wellFormedImage("a.woff", woff(["COLR", "CPAL"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CPAL", "COLR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "COLR", "CPAL"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF CPAL table with no COLR table", () => {
    expect(wellFormedImage("a.woff", woff(["CPAL"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "CPAL"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CPAL", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "CPAL"]))).toBeNull();
  });
  it("rejects a CPAL with no COLR whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["CPAL", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["CPAL", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["CPAL", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate CPAL and COLR tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["CPAL", "CPAL", "COLR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["COLR", "CPAL", "CPAL"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["COLR", "COLR", "CPAL"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CPAL", "COLR", "COLR"]))).toBeNull();
  });
});
