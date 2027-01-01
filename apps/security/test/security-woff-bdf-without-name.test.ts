// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'BDF ' — BDF Properties Table and
// 'name' — Naming Table tables): a WOFF file wraps an OpenType font, and the 'BDF ' table (BDF Properties Table) records the BDF properties for the font, and the 'name' table (Naming Table) supplies the name strings identifying that font, so 'BDF ' is meaningful only alongside 'name'.
// A WOFF directory with 'BDF ' but no 'name' supplies BDF properties for a font with no 'name' table holding the name strings identifying that font, so it is not a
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

describe("scanner WOFF BDF  without name (WOFF wraps OpenType; OpenType BDF /name spec: BDF  is meaningful only alongside name) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose BDF  table has its name table", () => {
    expect(wellFormedImage("a.woff", woff(["name", "BDF "]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["BDF ", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name", "BDF "]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF BDF  table with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["BDF "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "BDF "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["BDF ", "head", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "BDF "]))).toBeNull();
  });
  it("rejects a BDF  with no name whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["BDF ", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["BDF ", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["BDF ", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate BDF  and name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["BDF ", "BDF ", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "BDF ", "BDF "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "BDF "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["BDF ", "name", "name"]))).toBeNull();
  });
});
