// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'DSIG' — Digital Signature Table and
// 'maxp' — Maximum Profile Table tables): a WOFF file wraps an OpenType font, and the 'DSIG' table (Digital Signature Table) contains a digital signature authenticating the font, and the 'maxp' table (Maximum Profile Table) establishes the maximum profile of the font, including the glyph count that the signed font declares, so a 'DSIG' signature is meaningful only alongside 'maxp'.
// A WOFF directory with 'DSIG' but no 'maxp' authenticates a font with no 'maxp' table whose maximum profile could declare the glyphs the signature covers, so it is not a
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

describe("scanner WOFF DSIG without maxp (WOFF wraps OpenType; OpenType DSIG/maxp spec: DSIG is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose DSIG table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "DSIG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["DSIG", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "DSIG"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "head"]))).toBe("woff");
  });
  it("rejects a WOFF DSIG table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["DSIG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "DSIG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["DSIG", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "DSIG"]))).toBeNull();
  });
  it("rejects a DSIG with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["DSIG", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["DSIG", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["DSIG", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate DSIG and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["DSIG", "DSIG", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "DSIG", "DSIG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "DSIG"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["DSIG", "maxp", "maxp"]))).toBeNull();
  });
});
