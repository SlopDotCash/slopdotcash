// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'fdsc' — Font Descriptor Table and
// 'feat' — Feature Name Table tables): a WOFF file wraps an OpenType font, and the 'fdsc' table (Font Descriptor Table) describes the style of the font as values for feature types such as weight, width and slant, and the 'feat' table (Feature Name Table) defines the feature types and selectors those descriptor values refer to, so 'fdsc' is meaningful only alongside 'feat'.
// A WOFF directory with 'fdsc' but no 'feat' supplies style descriptor values for a font with no 'feat' table defining any feature types or selectors for them to refer to, so it is not a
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

describe("scanner WOFF fdsc without feat (WOFF wraps OpenType; OpenType fdsc/feat spec: fdsc is meaningful only alongside feat) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose fdsc table has its feat table", () => {
    expect(wellFormedImage("a.woff", woff(["feat", "fdsc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["fdsc", "feat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "feat", "fdsc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF fdsc table with no feat table", () => {
    expect(wellFormedImage("a.woff", woff(["fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fdsc", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "fdsc"]))).toBeNull();
  });
  it("rejects a fdsc with no feat whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fdsc", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fdsc", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fdsc", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate fdsc and feat tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["fdsc", "fdsc", "feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["feat", "fdsc", "fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["feat", "feat", "fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fdsc", "feat", "feat"]))).toBeNull();
  });
});
