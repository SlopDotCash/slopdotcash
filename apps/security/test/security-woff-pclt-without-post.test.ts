// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'PCLT' — PCL 5 Table and
// 'post' — PostScript Table tables): a WOFF file wraps an OpenType font, and the 'PCLT' table (PCL 5 Table) identifies the font to PCL printers by its typeface and character complement, and the 'post' table (PostScript Table) supplies the glyph names that identify the characters in that complement, so 'PCLT' is meaningful only alongside 'post'.
// A WOFF directory with 'PCLT' but no 'post' supplies PCL printer identification for a font with no 'post' table holding the glyph names for its character complement, so it is not a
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

describe("scanner WOFF PCLT without post (WOFF wraps OpenType; OpenType PCLT/post spec: PCLT is meaningful only alongside post) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose PCLT table has its post table", () => {
    expect(wellFormedImage("a.woff", woff(["post", "PCLT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["PCLT", "post"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "post", "PCLT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF PCLT table with no post table", () => {
    expect(wellFormedImage("a.woff", woff(["PCLT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "PCLT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["PCLT", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "PCLT"]))).toBeNull();
  });
  it("rejects a PCLT with no post whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["PCLT", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["PCLT", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["PCLT", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate PCLT and post tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["PCLT", "PCLT", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "PCLT", "PCLT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "post", "PCLT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["PCLT", "post", "post"]))).toBeNull();
  });
});
