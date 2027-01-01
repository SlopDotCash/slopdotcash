// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'just' — Justification Table and
// 'name' — Naming Table tables): a WOFF file wraps an OpenType font, and the 'just' table (Justification Table) records the justification information that adjusts glyph spacing of the font when text is justified, and the 'name' table (Naming Table) records the naming strings that identify that font, so 'just' is meaningful only alongside 'name'.
// A WOFF directory with 'just' but no 'name' supplies justification information for a font with no 'name' table identifying the font whose glyph spacing it adjusts, so it is not a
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

describe("scanner WOFF just without name (WOFF wraps OpenType; OpenType just/name spec: just is meaningful only alongside name) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose just table has its name table", () => {
    expect(wellFormedImage("a.woff", woff(["name", "just"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["just", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "name", "just"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF just table with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["just"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "just"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["just", "maxp", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "just"]))).toBeNull();
  });
  it("rejects a just with no name whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["just", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["just", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["just", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate just and name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["just", "just", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "just", "just"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "just"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["just", "name", "name"]))).toBeNull();
  });
});
