// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'hdmx' — Horizontal Device Metrics Table and
// 'hhea' — Horizontal Header Table tables): a WOFF file wraps an OpenType font, and the 'hdmx' table (Horizontal Device Metrics Table) contains glyph advance widths scaled to particular pixel-per-em sizes for horizontal layout, and the 'hhea' table (Horizontal Header Table) defines the horizontal metrics, including ascender, descender and maximum advance width, that those scaled widths belong to, so 'hdmx' is meaningful only alongside 'hhea'.
// A WOFF directory with 'hdmx' but no 'hhea' supplies scaled horizontal advance widths for a font with no 'hhea' table defining any horizontal metrics for them to belong to, so it is not a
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

describe("scanner WOFF hdmx without hhea (WOFF wraps OpenType; OpenType hdmx/hhea spec: hdmx is meaningful only alongside hhea) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose hdmx table has its hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["hhea", "hdmx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["hdmx", "hhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "hhea", "hdmx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF hdmx table with no hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["hdmx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "hdmx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hdmx", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "hdmx"]))).toBeNull();
  });
  it("rejects a hdmx with no hhea whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["hdmx", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["hdmx", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["hdmx", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate hdmx and hhea tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["hdmx", "hdmx", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "hdmx", "hdmx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "hhea", "hdmx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hdmx", "hhea", "hhea"]))).toBeNull();
  });
});
