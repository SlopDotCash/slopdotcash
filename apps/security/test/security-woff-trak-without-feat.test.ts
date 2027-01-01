// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'trak' — Tracking Table and
// 'feat' — Feature Name Table tables): a WOFF file wraps an OpenType font, and the 'trak' table (Tracking Table) contains tracking data describing how glyph spacing is adjusted at different point sizes in Apple Advanced Typography layout, and the 'feat' table (Feature Name Table) defines the layout features and settings that such typography data is organised under, so 'trak' is meaningful only alongside 'feat'.
// A WOFF directory with 'trak' but no 'feat' supplies tracking data for a font with no 'feat' table defining the layout features it belongs to, so it is not a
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

describe("scanner WOFF trak without feat (WOFF wraps OpenType; OpenType trak/feat spec: trak is meaningful only alongside feat) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose trak table has its feat table", () => {
    expect(wellFormedImage("a.woff", woff(["feat", "trak"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["trak", "feat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "feat", "trak"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF trak table with no feat table", () => {
    expect(wellFormedImage("a.woff", woff(["trak"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "trak"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["trak", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "trak"]))).toBeNull();
  });
  it("rejects a trak with no feat whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["trak", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["trak", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["trak", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate trak and feat tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["trak", "trak", "feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["feat", "trak", "trak"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["feat", "feat", "trak"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["trak", "feat", "feat"]))).toBeNull();
  });
});
