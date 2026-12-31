// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'lcar' — Ligature Caret Table and
// 'hmtx' — Horizontal Metrics tables): a WOFF file wraps an OpenType font, and the 'lcar' table (Ligature Caret Table) records caret positions within ligature glyphs, and the 'hmtx' table (Horizontal Metrics) records the advance width and left side bearing of each glyph in the font, so 'lcar' is meaningful only alongside 'hmtx'.
// A WOFF directory with 'lcar' but no 'hmtx' supplies ligature caret positions for a font with no 'hmtx' table recording its horizontal metrics, so it is not a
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

describe("scanner WOFF lcar without hmtx (WOFF wraps OpenType; OpenType lcar/hmtx spec: lcar is meaningful only alongside hmtx) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose lcar table has its hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["hmtx", "lcar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["lcar", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "hmtx", "lcar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF lcar table with no hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["lcar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "lcar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["lcar", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "lcar"]))).toBeNull();
  });
  it("rejects a lcar with no hmtx whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["lcar", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["lcar", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["lcar", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate lcar and hmtx tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["lcar", "lcar", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "lcar", "lcar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "hmtx", "lcar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["lcar", "hmtx", "hmtx"]))).toBeNull();
  });
});
