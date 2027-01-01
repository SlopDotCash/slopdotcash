// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF - Web Open Font Format; OpenType 'fdsc' and
// 'head' tables): Per OpenType, the 'fdsc' (Font Descriptor) table holds font descriptor values measured in design units defined by the unitsPerEm in the required 'head' table, so a font carrying 'fdsc' is meaningful only alongside 'head'. A WOFF directory with 'fdsc' but no 'head' has font descriptor data with no scale.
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

describe("scanner WOFF fdsc without head (WOFF wraps OpenType; OpenType fdsc/head spec: fdsc is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose fdsc table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "fdsc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["fdsc", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "fdsc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head"]))).toBe("woff");
  });
  it("rejects a WOFF fdsc table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fdsc", "fdsc", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "fdsc"]))).toBeNull();
  });
  it("rejects a fdsc with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fdsc", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fdsc", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fdsc", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate fdsc and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["fdsc", "fdsc", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "fdsc", "fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fdsc", "head", "head"]))).toBeNull();
  });
});
