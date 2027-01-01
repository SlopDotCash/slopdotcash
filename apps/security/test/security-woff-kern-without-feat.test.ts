// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'kern' — Kerning Table and
// 'feat' — Feature Name Table tables): a WOFF file wraps an OpenType font, and the 'kern' table (Kerning Table) contains pair kerning adjustments applied between glyphs during Apple Advanced Typography layout, and the 'feat' table (Feature Name Table) defines the layout features and settings that such typography data is organised under, so 'kern' is meaningful only alongside 'feat'.
// A WOFF directory with 'kern' but no 'feat' supplies kerning data for a font with no 'feat' table defining the layout features it belongs to, so it is not a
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

describe("scanner WOFF kern without feat (WOFF wraps OpenType; OpenType kern/feat spec: kern is meaningful only alongside feat) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose kern table has its feat table", () => {
    expect(wellFormedImage("a.woff", woff(["feat", "kern"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["kern", "feat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "feat", "kern"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF kern table with no feat table", () => {
    expect(wellFormedImage("a.woff", woff(["kern"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "kern"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["kern", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "kern"]))).toBeNull();
  });
  it("rejects a kern with no feat whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["kern", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["kern", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["kern", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate kern and feat tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["kern", "kern", "feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["feat", "kern", "kern"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["feat", "feat", "kern"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["kern", "feat", "feat"]))).toBeNull();
  });
});
