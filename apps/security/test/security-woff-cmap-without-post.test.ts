// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'cmap' — Character to Glyph Index Mapping and
// 'post' — PostScript Table tables): a WOFF file wraps an OpenType font, and the 'cmap' table (Character to Glyph Index Mapping) maps character codes to glyph indices, and the 'post' table (PostScript Table) records the PostScript glyph names and information for the font those glyphs belong to, so 'cmap' is meaningful only alongside 'post'.
// A WOFF directory with 'cmap' but no 'post' supplies character-to-glyph mapping for a font with no 'post' table recording its PostScript glyph names, so it is not a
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

describe("scanner WOFF cmap without post (WOFF wraps OpenType; OpenType cmap/post spec: cmap is meaningful only alongside post) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose cmap table has its post table", () => {
    expect(wellFormedImage("a.woff", woff(["post", "cmap"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "post"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["name", "post", "cmap"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["name", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF cmap table with no post table", () => {
    expect(wellFormedImage("a.woff", woff(["cmap"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "cmap"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "name", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "cmap"]))).toBeNull();
  });
  it("rejects a cmap with no post whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["name", [0, 0, 0, 0]], ["cmap", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["name", [0, 0, 0, 0]], ["cmap", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["name", [0, 0, 0, 0]], ["cmap", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate cmap and post tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["cmap", "cmap", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "cmap", "cmap"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "post", "cmap"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "post", "post"]))).toBeNull();
  });
});
