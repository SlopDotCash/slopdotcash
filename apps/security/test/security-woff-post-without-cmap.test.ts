// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'post' — PostScript and
// 'cmap' — Character to Glyph Index Mapping tables): a WOFF file wraps an OpenType font, and the 'post' table (PostScript) holds PostScript glyph names for glyphs identified by glyph ID, and the 'cmap' table (Character to Glyph Index Mapping) maps character codes to those glyph IDs, so 'post' is meaningful only alongside 'cmap'.
// A WOFF directory with 'post' but no 'cmap' names glyphs that no character code can reach, so it is not a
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

describe("scanner WOFF post without cmap (WOFF wraps OpenType; OpenType post/cmap spec: post is meaningful only alongside cmap) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose post table has its cmap table", () => {
    expect(wellFormedImage("a.woff", woff(["cmap", "post"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["post", "cmap"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "cmap", "post"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF post table with no cmap table", () => {
    expect(wellFormedImage("a.woff", woff(["post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "post"]))).toBeNull();
  });
  it("rejects a post with no cmap whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["post", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["post", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["post", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate post and cmap tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["post", "post", "cmap"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "post", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "cmap", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "cmap", "cmap"]))).toBeNull();
  });
});
