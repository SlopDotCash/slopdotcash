// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'EBDT' — Embedded Bitmap Data Table and
// 'hmtx' — Horizontal Metrics tables): a WOFF file wraps an OpenType font, and the 'EBDT' table (Embedded Bitmap Data Table) records the embedded bitmap image data for glyphs, and the 'hmtx' table (Horizontal Metrics) records the advance width and left side bearing of each glyph in the font, so 'EBDT' is meaningful only alongside 'hmtx'.
// A WOFF directory with 'EBDT' but no 'hmtx' supplies embedded bitmap glyph data for a font with no 'hmtx' table recording its horizontal metrics, so it is not a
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

describe("scanner WOFF EBDT without hmtx (WOFF wraps OpenType; OpenType EBDT/hmtx spec: EBDT is meaningful only alongside hmtx) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose EBDT table has its hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["hmtx", "EBDT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["EBDT", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "hmtx", "EBDT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF EBDT table with no hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBDT", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "EBDT"]))).toBeNull();
  });
  it("rejects a EBDT with no hmtx whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBDT", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBDT", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBDT", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate EBDT and hmtx tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["EBDT", "EBDT", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "EBDT", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "hmtx", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBDT", "hmtx", "hmtx"]))).toBeNull();
  });
});
