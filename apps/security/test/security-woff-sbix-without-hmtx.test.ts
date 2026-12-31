// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'sbix' — Standard Bitmap Graphics Table and
// 'hmtx' — Horizontal Metrics tables): a WOFF file wraps an OpenType font, and the 'sbix' table (Standard Bitmap Graphics Table) records bitmap images for glyphs at a range of sizes, and the 'hmtx' table (Horizontal Metrics) records the advance width and left side bearing of each glyph in the font, so 'sbix' is meaningful only alongside 'hmtx'.
// A WOFF directory with 'sbix' but no 'hmtx' supplies bitmap glyph images for a font with no 'hmtx' table recording its horizontal metrics, so it is not a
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

describe("scanner WOFF sbix without hmtx (WOFF wraps OpenType; OpenType sbix/hmtx spec: sbix is meaningful only alongside hmtx) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose sbix table has its hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["hmtx", "sbix"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["sbix", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "hmtx", "sbix"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF sbix table with no hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["sbix"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "sbix"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["sbix", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "sbix"]))).toBeNull();
  });
  it("rejects a sbix with no hmtx whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["sbix", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["sbix", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["sbix", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate sbix and hmtx tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["sbix", "sbix", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "sbix", "sbix"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "hmtx", "sbix"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["sbix", "hmtx", "hmtx"]))).toBeNull();
  });
});
