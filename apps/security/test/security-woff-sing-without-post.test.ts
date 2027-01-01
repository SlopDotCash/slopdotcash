// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'SING' — Glyphlet Table and
// 'post' — PostScript Table tables): a WOFF file wraps an OpenType font, and the 'SING' table (Glyphlet Table) records glyphlet glyphs supplied with the font, and the 'post' table (PostScript Table) supplies the glyph names identifying those glyphlet glyphs, so 'SING' is meaningful only alongside 'post'.
// A WOFF directory with 'SING' but no 'post' supplies glyphlet glyphs for a font with no 'post' table holding the glyph names identifying those glyphs, so it is not a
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

describe("scanner WOFF SING without post (WOFF wraps OpenType; OpenType SING/post spec: SING is meaningful only alongside post) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose SING table has its post table", () => {
    expect(wellFormedImage("a.woff", woff(["post", "SING"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["SING", "post"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "post", "SING"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF SING table with no post table", () => {
    expect(wellFormedImage("a.woff", woff(["SING"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "SING"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["SING", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "SING"]))).toBeNull();
  });
  it("rejects a SING with no post whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["SING", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["SING", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["SING", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate SING and post tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["SING", "SING", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "SING", "SING"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "post", "SING"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["SING", "post", "post"]))).toBeNull();
  });
});
