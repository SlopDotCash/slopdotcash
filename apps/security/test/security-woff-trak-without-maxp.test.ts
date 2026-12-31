// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF - Web Open Font Format; OpenType 'trak' and
// 'maxp' tables): a WOFF file wraps an OpenType font, and the 'trak' (Tracking) table's track data holds a tracking value for every glyph at each track/size combination, and the glyph total those values cover is numGlyphs in 'maxp' (Maximum Profile), a required table, so 'trak' is meaningful only alongside 'maxp',
// so a directory with 'trak' but no 'maxp' is not a complete font.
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

describe("scanner WOFF trak without maxp (WOFF wraps OpenType; OpenType trak/maxp spec: trak is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose trak table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "trak"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["trak", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "trak"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "loca"]))).toBe("woff");
  });
  it("rejects a WOFF trak table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["trak"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "trak"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["trak", "loca", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "trak"]))).toBeNull();
  });
  it("rejects a trak with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["trak", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["trak", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["trak", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate trak and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["trak", "trak", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "trak", "trak"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "trak"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["trak", "maxp", "maxp"]))).toBeNull();
  });
});
