// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'Glat' — Glyph Attribute Table and
// 'hmtx' — Horizontal Metrics tables): a WOFF file wraps an OpenType font, and the 'Glat' table (Glyph Attribute Table) records the Graphite glyph attributes of the glyphs in the font, and the 'hmtx' table (Horizontal Metrics) records the advance width and left side bearing of each glyph in the font, so 'Glat' is meaningful only alongside 'hmtx'.
// A WOFF directory with 'Glat' but no 'hmtx' supplies Graphite glyph attributes for a font with no 'hmtx' table recording its horizontal metrics, so it is not a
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

describe("scanner WOFF Glat without hmtx (WOFF wraps OpenType; OpenType Glat/hmtx spec: Glat is meaningful only alongside hmtx) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose Glat table has its hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["hmtx", "Glat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Glat", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "hmtx", "Glat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF Glat table with no hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["Glat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "Glat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Glat", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "Glat"]))).toBeNull();
  });
  it("rejects a Glat with no hmtx whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Glat", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Glat", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Glat", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate Glat and hmtx tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["Glat", "Glat", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "Glat", "Glat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "hmtx", "Glat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Glat", "hmtx", "hmtx"]))).toBeNull();
  });
});
