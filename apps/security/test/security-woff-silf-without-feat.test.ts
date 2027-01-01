// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'Silf' — Graphite Table and
// 'Feat' — Feature Table tables): a WOFF file wraps an OpenType font, and the 'Silf' table (Graphite Table) contains the Graphite shaping rules that position and substitute glyphs, and those rules test feature settings whose features are defined in the 'Feat' table (Feature Table), so 'Silf' shaping rules are meaningful only alongside 'Feat'.
// A WOFF directory with 'Silf' but no 'Feat' supplies Graphite shaping rules for a font with no 'Feat' table defining any of the features those rules test, so it is not a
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

describe("scanner WOFF Silf without Feat (WOFF wraps OpenType; OpenType Silf/Feat spec: Silf is meaningful only alongside Feat) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose Silf table has its Feat table", () => {
    expect(wellFormedImage("a.woff", woff(["Feat", "Silf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Silf", "Feat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "Feat", "Silf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF Silf table with no Feat table", () => {
    expect(wellFormedImage("a.woff", woff(["Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Silf", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "Silf"]))).toBeNull();
  });
  it("rejects a Silf with no Feat whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Silf", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Silf", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Silf", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate Silf and Feat tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["Silf", "Silf", "Feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Feat", "Silf", "Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Feat", "Feat", "Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Silf", "Feat", "Feat"]))).toBeNull();
  });
});
