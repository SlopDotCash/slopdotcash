// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'VDMX' — Vertical Device Metrics Table and
// 'head' — Font Header Table tables): a WOFF file wraps an OpenType font, and the 'VDMX' table (Vertical Device Metrics Table) records vertical device metrics for the font, the yMax and yMin extents of glyphs at specific ppem sizes, and the 'head' table (Font Header Table) records global font information such as unitsPerEm, the font bounding box, and macStyle, so 'VDMX' is meaningful only alongside 'head'.
// A WOFF directory with 'VDMX' but no 'head' supplies vertical device metrics for a font with no 'head' table recording its global font information, so it is not a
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

describe("scanner WOFF VDMX without head (WOFF wraps OpenType; OpenType VDMX/head spec: VDMX is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose VDMX table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "VDMX"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["VDMX", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "VDMX"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF VDMX table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "VDMX"]))).toBeNull();
  });
  it("rejects a VDMX with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VDMX", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VDMX", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VDMX", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate VDMX and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["VDMX", "VDMX", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "VDMX", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "head", "head"]))).toBeNull();
  });
});
