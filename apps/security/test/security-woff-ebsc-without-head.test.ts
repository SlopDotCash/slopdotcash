// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'ebsc' — Embedded Bitmap Scaling and
// 'head' — Font Header tables): a WOFF file wraps an OpenType font, and the 'ebsc' table (Embedded Bitmap Scaling) holds the embedded bitmap scaling data that scales the bitmap glyph strikes in the font, and the 'head' table (Font Header) records the global information for the font those strikes belong to, so 'ebsc' is meaningful only alongside 'head'.
// A WOFF directory with 'ebsc' but no 'head' supplies embedded bitmap scaling data for a font with no 'head' table recording its global information, so it is not a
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

describe("scanner WOFF ebsc without head (WOFF wraps OpenType; OpenType ebsc/head spec: ebsc is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose ebsc table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "ebsc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["ebsc", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["name", "head", "ebsc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["name", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF ebsc table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["ebsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "ebsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["ebsc", "name", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "ebsc"]))).toBeNull();
  });
  it("rejects a ebsc with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["name", [0, 0, 0, 0]], ["ebsc", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["name", [0, 0, 0, 0]], ["ebsc", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["name", [0, 0, 0, 0]], ["ebsc", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate ebsc and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["ebsc", "ebsc", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "ebsc", "ebsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "ebsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["ebsc", "head", "head"]))).toBeNull();
  });
});
