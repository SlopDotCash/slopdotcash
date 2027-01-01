// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'MMFX' — Multiple Master Font Metrics Table and
// 'name' — Naming Table tables): a WOFF file wraps an OpenType font, and the 'MMFX' table (Multiple Master Font Metrics Table) records the multiple master metrics for the font, and the 'name' table (Naming Table) records the naming strings that identify that font, so 'MMFX' is meaningful only alongside 'name'.
// A WOFF directory with 'MMFX' but no 'name' supplies multiple master metrics for a font with no 'name' table identifying the font they describe, so it is not a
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

describe("scanner WOFF MMFX without name (WOFF wraps OpenType; OpenType MMFX/name spec: MMFX is meaningful only alongside name) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose MMFX table has its name table", () => {
    expect(wellFormedImage("a.woff", woff(["name", "MMFX"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["MMFX", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "name", "MMFX"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF MMFX table with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["MMFX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "MMFX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MMFX", "maxp", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "MMFX"]))).toBeNull();
  });
  it("rejects a MMFX with no name whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MMFX", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MMFX", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["MMFX", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate MMFX and name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["MMFX", "MMFX", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "MMFX", "MMFX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "MMFX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["MMFX", "name", "name"]))).toBeNull();
  });
});
