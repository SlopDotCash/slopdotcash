// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'maxp' — Maximum
// Profile table): a WOFF file wraps an OpenType font, and 'maxp' is a
// required table in every OpenType font; even its shortest (version 0.5)
// form holds a 4-byte version plus the 2-byte numGlyphs count, so a
// 'maxp' whose original (uncompressed) length is under 6 bytes cannot
// state how many glyphs the font has. A WOFF directory with no 'maxp'
// leaves the glyph count unstated, so neither shape is a complete font.
// For WOFF the original length bounds the table, not the compressed
// length.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const maxp = (): number[] => [0x00, 0x05, 0x00, 0x00, 0x00, 0x01];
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
const woff = (tags: ReadonlyArray<string>): Uint8Array =>
  woffSized(tags.map((tag) => [tag, tag === "maxp" ? maxp() : [0, 0, 0, 0]] as const));

describe("scanner WOFF without maxp (WOFF wraps OpenType; OpenType maxp spec: required, version+numGlyphs 6 bytes) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font beside its required maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["glyf", "maxp", "head"]))).toBe("woff");
  });
  it("rejects a WOFF font with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "head", "name"]))).toBeNull();
  });
  it("rejects a maxp whose original length is shorter than version+numGlyphs", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["maxp", [0, 0], 5]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["maxp", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["maxp", [0, 0], 6]]))).toBe("woff");
  });
  it("rejects duplicate maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "head"]))).toBeNull();
  });
});
