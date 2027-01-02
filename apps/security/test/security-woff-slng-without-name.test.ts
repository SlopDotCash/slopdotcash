// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'slng' — Supported Languages metadata and
// 'name' — Naming Table tables): a WOFF file wraps an OpenType font, and the 'slng' tag supplies supported-language metadata indicating the languages and scripts the font is declared capable of supporting, and the 'name' table (Naming Table) supplies the name strings identifying that font, so 'slng' is meaningful only alongside 'name'.
// A WOFF directory with 'slng' but no 'name' supplies supported-language metadata for a font with no 'name' table holding the name strings identifying that font, so it is not a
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

describe("scanner WOFF slng without name (WOFF wraps OpenType; OpenType slng/name spec: slng is meaningful only alongside name) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose slng table has its name table", () => {
    expect(wellFormedImage("a.woff", woff(["name", "slng"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["slng", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name", "slng"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF slng table with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["slng"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "slng"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["slng", "head", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "slng"]))).toBeNull();
  });
  it("rejects a slng with no name whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["slng", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["slng", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["slng", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate slng and name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["slng", "slng", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "slng", "slng"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "slng"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["slng", "name", "name"]))).toBeNull();
  });
});
