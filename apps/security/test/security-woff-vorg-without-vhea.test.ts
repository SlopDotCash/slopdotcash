// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'VORG' — Vertical Origin Table and
// 'vhea' — Vertical Header Table tables): a WOFF file wraps an OpenType font, and the 'VORG' table (Vertical Origin Table) gives the vertical origin y-coordinate of each glyph for vertical layout, and the 'vhea' table (Vertical Header Table) defines the vertical metrics, such as ascender and descender, that vertical layout is expressed against, so 'VORG' is meaningful only alongside 'vhea'.
// A WOFF directory with 'VORG' but no 'vhea' supplies glyph vertical origins for a font with no 'vhea' table defining the vertical metrics they are expressed against, so it is not a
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

describe("scanner WOFF VORG without vhea (WOFF wraps OpenType; OpenType VORG/vhea spec: VORG is meaningful only alongside vhea) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose VORG table has its vhea table", () => {
    expect(wellFormedImage("a.woff", woff(["vhea", "VORG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["VORG", "vhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "vhea", "VORG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF VORG table with no vhea table", () => {
    expect(wellFormedImage("a.woff", woff(["VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VORG", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "VORG"]))).toBeNull();
  });
  it("rejects a VORG with no vhea whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VORG", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VORG", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VORG", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate VORG and vhea tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["VORG", "VORG", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vhea", "VORG", "VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vhea", "vhea", "VORG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VORG", "vhea", "vhea"]))).toBeNull();
  });
});
