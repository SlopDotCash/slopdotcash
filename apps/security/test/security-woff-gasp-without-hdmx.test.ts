// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'gasp' — Grid-fitting and Scan-conversion Procedure Table and
// 'hdmx' — Horizontal Device Metrics Table tables): a WOFF file wraps an OpenType font, and the 'gasp' table (Grid-fitting and Scan-conversion Procedure Table) defines, for ranges of pixel sizes, whether grid-fitting and grayscale rendering should be used at those sizes, and the 'hdmx' table (Horizontal Device Metrics Table) records the precomputed horizontal advance widths for specific pixel-per-em sizes, so 'gasp' size ranges are meaningful only alongside 'hdmx'.
// A WOFF directory with 'gasp' but no 'hdmx' defines rendering behaviour by size range for a font with no 'hdmx' table whose size-specific horizontal widths that behaviour would apply to, so it is not a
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

describe("scanner WOFF gasp without hdmx (WOFF wraps OpenType; OpenType gasp/hdmx spec: gasp is meaningful only alongside hdmx) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose gasp table has its hdmx table", () => {
    expect(wellFormedImage("a.woff", woff(["hdmx", "gasp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["gasp", "hdmx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "hdmx", "gasp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "head"]))).toBe("woff");
  });
  it("rejects a WOFF gasp table with no hdmx table", () => {
    expect(wellFormedImage("a.woff", woff(["gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "gasp"]))).toBeNull();
  });
  it("rejects a gasp with no hdmx whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["gasp", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["gasp", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["gasp", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate gasp and hdmx tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["gasp", "gasp", "hdmx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hdmx", "gasp", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hdmx", "hdmx", "gasp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "hdmx", "hdmx"]))).toBeNull();
  });
});
