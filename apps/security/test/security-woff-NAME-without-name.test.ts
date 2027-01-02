// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'NAME' — Naming Table (uppercase tag variant) and
// 'name' — Naming Table tables): a WOFF file wraps an OpenType font, and the 'NAME' table (uppercase tag variant) supplies the name strings identifying the font, and the 'name' table (Naming Table) supplies the name strings identifying that font, so 'NAME' is meaningful only alongside 'name'.
// A WOFF directory with 'NAME' but no 'name' supplies name strings for a font with no 'name' table holding the name strings identifying that font, so it is not a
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

describe("scanner WOFF NAME without name (WOFF wraps OpenType; OpenType NAME/name spec: NAME is meaningful only alongside name) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose NAME table has its name table", () => {
    expect(wellFormedImage("a.woff", woff(["name", "NAME"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["NAME", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name", "NAME"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF NAME table with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["NAME"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "NAME"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["NAME", "head", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "NAME"]))).toBeNull();
  });
  it("rejects a NAME with no name whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["NAME", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["NAME", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["NAME", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate NAME and name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["NAME", "NAME", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "NAME", "NAME"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "NAME"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["NAME", "name", "name"]))).toBeNull();
  });
});
