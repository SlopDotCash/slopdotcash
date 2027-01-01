// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'LTSH' — Linear Threshold Table and
// 'VDMX' — Vertical Device Metrics Table tables): a WOFF file wraps an OpenType font, and the 'LTSH' table (Linear Threshold Table) records, for each glyph, the pixel-per-em size at and above which its advance width scales linearly, and the 'VDMX' table (Vertical Device Metrics Table) records the precomputed vertical metrics for specific pixel-per-em sizes, so 'LTSH' linear thresholds are meaningful only alongside 'VDMX'.
// A WOFF directory with 'LTSH' but no 'VDMX' defines per-glyph linear thresholds for a font with no 'VDMX' table whose size-specific vertical metrics could complete the device metrics at those sizes, so it is not a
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

describe("scanner WOFF LTSH without VDMX (WOFF wraps OpenType; OpenType LTSH/VDMX spec: LTSH is meaningful only alongside VDMX) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose LTSH table has its VDMX table", () => {
    expect(wellFormedImage("a.woff", woff(["VDMX", "LTSH"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["LTSH", "VDMX"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "VDMX", "LTSH"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "head"]))).toBe("woff");
  });
  it("rejects a WOFF LTSH table with no VDMX table", () => {
    expect(wellFormedImage("a.woff", woff(["LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["LTSH", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "LTSH"]))).toBeNull();
  });
  it("rejects a LTSH with no VDMX whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["LTSH", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["LTSH", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["LTSH", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate LTSH and VDMX tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["LTSH", "LTSH", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "LTSH", "LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "VDMX", "LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["LTSH", "VDMX", "VDMX"]))).toBeNull();
  });
});
