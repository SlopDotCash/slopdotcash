// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'AVAR' — Axis Variations Table (uppercase tag variant) and
// 'name' — Naming Table tables): a WOFF file wraps an OpenType font, and the 'AVAR' table supplies axis variation mappings for the font's variation axes, and the 'name' table (Naming Table) supplies the name strings identifying that font, so 'AVAR' is meaningful only alongside 'name'.
// A WOFF directory with 'AVAR' but no 'name' supplies axis variation mappings for a font with no 'name' table holding the name strings identifying that font, so it is not a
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

describe("scanner WOFF AVAR without name (WOFF wraps OpenType; OpenType AVAR/name spec: AVAR is meaningful only alongside name) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose AVAR table has its name table", () => {
    expect(wellFormedImage("a.woff", woff(["name", "AVAR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["AVAR", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name", "AVAR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF AVAR table with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["AVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "AVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["AVAR", "head", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "AVAR"]))).toBeNull();
  });
  it("rejects a AVAR with no name whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["AVAR", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["AVAR", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["AVAR", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate AVAR and name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["AVAR", "AVAR", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "AVAR", "AVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "AVAR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["AVAR", "name", "name"]))).toBeNull();
  });
});
