// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'gasp' — Grid-fitting and Scan-conversion Procedure Table and
// 'LTSH' — Linear Threshold Table tables): a WOFF file wraps an OpenType font, and the 'gasp' table (Grid-fitting and Scan-conversion Procedure Table) defines, for ranges of pixel sizes, whether grid-fitting and grayscale rendering should be used at those sizes, and the 'LTSH' table (Linear Threshold Table) records, for each glyph, the pixel-per-em size at and above which its advance width scales linearly, so 'gasp' size ranges are meaningful only alongside 'LTSH'.
// A WOFF directory with 'gasp' but no 'LTSH' defines rendering behaviour by size range for a font with no 'LTSH' table whose thresholds could say from which sizes advance widths scale linearly, so it is not a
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

describe("scanner WOFF gasp without LTSH (WOFF wraps OpenType; OpenType gasp/LTSH spec: gasp is meaningful only alongside LTSH) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose gasp table has its LTSH table", () => {
    expect(wellFormedImage("a.woff", woff(["LTSH", "gasp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["gasp", "LTSH"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "LTSH", "gasp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "head"]))).toBe("woff");
  });
  it("rejects a WOFF gasp table with no LTSH table", () => {
    expect(wellFormedImage("a.woff", woff(["gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "gasp"]))).toBeNull();
  });
  it("rejects a gasp with no LTSH whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["gasp", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["gasp", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["gasp", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate gasp and LTSH tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["gasp", "gasp", "LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["LTSH", "gasp", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["LTSH", "LTSH", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "LTSH", "LTSH"]))).toBeNull();
  });
});
