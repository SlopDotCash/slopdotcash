// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF - Web Open Font Format; OpenType 'morx' and
// 'head' tables): Per OpenType, the 'morx' (Extended Metamorphosis) table holds Apple Advanced Typography glyph metamorphosis data positioned in design units defined by the unitsPerEm in the required 'head' table, so a font carrying 'morx' is meaningful only alongside 'head'. A WOFF directory with 'morx' but no 'head' has extended metamorphosis data with no scale.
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

describe("scanner WOFF morx without head (WOFF wraps OpenType; OpenType morx/head spec: morx is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose morx table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "morx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["morx", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "morx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head"]))).toBe("woff");
  });
  it("rejects a WOFF morx table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["morx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "morx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["morx", "morx", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "morx"]))).toBeNull();
  });
  it("rejects a morx with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["morx", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["morx", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["morx", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate morx and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["morx", "morx", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "morx", "morx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "morx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["morx", "head", "head"]))).toBeNull();
  });
});
