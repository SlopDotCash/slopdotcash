// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'acnt' — Accent Attachment Table and
// 'name' — Naming Table tables): a WOFF file wraps an OpenType font, and the 'acnt' table (Accent Attachment Table) records the accent attachment points of the font glyphs that carry accents, and the 'name' table (Naming Table) records the naming strings that identify that font, so 'acnt' is meaningful only alongside 'name'.
// A WOFF directory with 'acnt' but no 'name' supplies accent attachment points for a font with no 'name' table identifying the font whose glyphs they attach to, so it is not a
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

describe("scanner WOFF acnt without name (WOFF wraps OpenType; OpenType acnt/name spec: acnt is meaningful only alongside name) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose acnt table has its name table", () => {
    expect(wellFormedImage("a.woff", woff(["name", "acnt"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["acnt", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "name", "acnt"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF acnt table with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["acnt"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "acnt"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["acnt", "maxp", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "acnt"]))).toBeNull();
  });
  it("rejects a acnt with no name whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["acnt", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["acnt", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["acnt", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate acnt and name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["acnt", "acnt", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "acnt", "acnt"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "acnt"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["acnt", "name", "name"]))).toBeNull();
  });
});
