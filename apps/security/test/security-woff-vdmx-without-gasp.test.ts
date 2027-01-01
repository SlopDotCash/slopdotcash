// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'VDMX' — Vertical Device Metrics Table and
// 'gasp' — Grid-fitting and Scan-conversion Procedure Table tables): a WOFF file wraps an OpenType font, and the 'VDMX' table (Vertical Device Metrics Table) records precomputed vertical metrics for specific pixel-per-em sizes, and the 'gasp' table (Grid-fitting and Scan-conversion Procedure Table) defines, for ranges of pixel sizes, whether grid-fitting and grayscale rendering should be used at those sizes, so 'VDMX' size-specific vertical metrics are meaningful only alongside 'gasp'.
// A WOFF directory with 'VDMX' but no 'gasp' defines size-specific vertical metrics for a font with no 'gasp' table whose size ranges could say how glyphs render at those sizes, so it is not a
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

describe("scanner WOFF VDMX without gasp (WOFF wraps OpenType; OpenType VDMX/gasp spec: VDMX is meaningful only alongside gasp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose VDMX table has its gasp table", () => {
    expect(wellFormedImage("a.woff", woff(["gasp", "VDMX"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["VDMX", "gasp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "gasp", "VDMX"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "head"]))).toBe("woff");
  });
  it("rejects a WOFF VDMX table with no gasp table", () => {
    expect(wellFormedImage("a.woff", woff(["VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "VDMX"]))).toBeNull();
  });
  it("rejects a VDMX with no gasp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["VDMX", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["VDMX", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["VDMX", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate VDMX and gasp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["VDMX", "VDMX", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "VDMX", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "gasp", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "gasp", "gasp"]))).toBeNull();
  });
});
