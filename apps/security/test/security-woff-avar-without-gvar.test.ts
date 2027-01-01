// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'avar' — Axis Variation Table and
// 'gvar' — Glyph Variation Table tables): a WOFF file wraps an OpenType font, and the 'avar' table (Axis Variation Table) provides segment maps that remap normalized axis coordinates across a variable font's design space, and the 'gvar' table (Glyph Variation Table) provides the glyph outline variation data evaluated at those remapped coordinates, so 'avar' axis remapping is meaningful only alongside 'gvar'.
// A WOFF directory with 'avar' but no 'gvar' supplies axis coordinate remapping data for a font with no 'gvar' table carrying any glyph outline variation to evaluate at the remapped coordinates, so it is not a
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

describe("scanner WOFF avar without gvar (WOFF wraps OpenType; OpenType avar/gvar spec: avar is meaningful only alongside gvar) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose avar table has its gvar table", () => {
    expect(wellFormedImage("a.woff", woff(["gvar", "avar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["avar", "gvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "gvar", "avar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF avar table with no gvar table", () => {
    expect(wellFormedImage("a.woff", woff(["avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["avar", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "avar"]))).toBeNull();
  });
  it("rejects a avar with no gvar whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["avar", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["avar", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["avar", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate avar and gvar tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["avar", "avar", "gvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gvar", "avar", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gvar", "gvar", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["avar", "gvar", "gvar"]))).toBeNull();
  });
});
