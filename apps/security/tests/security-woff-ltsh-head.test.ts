// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF - Web Open Font Format; OpenType 'LTSH' and
// 'head' tables): Per OpenType, the 'LTSH' (Linear Threshold) table holds a per-glyph ppem threshold at which each glyph, outlined in design units defined by the unitsPerEm in the required 'head' table, begins to scale linearly, so a font carrying 'LTSH' is meaningful only alongside 'head'. A WOFF directory with 'LTSH' but no 'head' has linear-scaling thresholds with no scale.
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

describe("scanner WOFF LTSH without head (WOFF wraps OpenType; OpenType LTSH/head spec: LTSH is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose LTSH table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "LTSH"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["LTSH", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "LTSH"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head"]))).toBe("woff");
  });
  it("rejects a WOFF LTSH table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["LTSH", "LTSH", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "LTSH"]))).toBeNull();
  });
  it("rejects a LTSH with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["LTSH", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["LTSH", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["LTSH", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate LTSH and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["LTSH", "LTSH", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "LTSH", "LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["LTSH", "head", "head"]))).toBeNull();
  });
});
