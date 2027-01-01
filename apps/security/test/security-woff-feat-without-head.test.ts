// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'feat' — Feature Name Table and
// 'head' — Font Header Table tables): a WOFF file wraps an OpenType font, and the 'feat' table (Feature Name Table) records the names and settings of the typographic features available in the font, and the 'head' table (Font Header Table) records global font information such as unitsPerEm, the font bounding box, and macStyle, so 'feat' is meaningful only alongside 'head'.
// A WOFF directory with 'feat' but no 'head' supplies typographic feature names and settings for a font with no 'head' table recording its global font information, so it is not a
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

describe("scanner WOFF feat without head (WOFF wraps OpenType; OpenType feat/head spec: feat is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose feat table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "feat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["feat", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "feat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF feat table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["feat", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "feat"]))).toBeNull();
  });
  it("rejects a feat with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["feat", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["feat", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["feat", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate feat and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["feat", "feat", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "feat", "feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["feat", "head", "head"]))).toBeNull();
  });
});
