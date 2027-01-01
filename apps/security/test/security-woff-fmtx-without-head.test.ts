// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'fmtx' — Font Metrics Table and
// 'head' — Font Header Table tables): a WOFF file wraps an OpenType font, and the 'fmtx' table (Font Metrics Table) specifies additional font metrics for the font, such as adjustments to glyph advance widths and side bearings used when laying out text, and the 'head' table (Font Header Table) records global font information such as unitsPerEm, the font bounding box, and macStyle, so 'fmtx' is meaningful only alongside 'head'.
// A WOFF directory with 'fmtx' but no 'head' supplies additional font-metrics data for a font with no 'head' table recording its global font information, so it is not a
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

describe("scanner WOFF fmtx without head (WOFF wraps OpenType; OpenType fmtx/head spec: fmtx is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose fmtx table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "fmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["fmtx", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "fmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF fmtx table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["fmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "fmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fmtx", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "fmtx"]))).toBeNull();
  });
  it("rejects a fmtx with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fmtx", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fmtx", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fmtx", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate fmtx and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["fmtx", "fmtx", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "fmtx", "fmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "fmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fmtx", "head", "head"]))).toBeNull();
  });
});
