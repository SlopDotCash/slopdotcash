// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'prop' — Glyph Properties Table and
// 'just' — Justification Table tables): a WOFF file wraps an OpenType font, and the 'prop' table (Glyph Properties Table) carries the properties of each glyph, including the justification class of each glyph, and the 'just' table (Justification Table) contains the justification information, organised by those justification classes, used to adjust glyph spacing when text is justified, so 'prop' is meaningful only alongside 'just'.
// A WOFF directory with 'prop' but no 'just' supplies glyph properties and justification classes for a font with no 'just' table carrying any justification information keyed by those classes, so it is not a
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

describe("scanner WOFF prop without just (WOFF wraps OpenType; OpenType prop/just spec: prop is meaningful only alongside just) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose prop table has its just table", () => {
    expect(wellFormedImage("a.woff", woff(["just", "prop"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["prop", "just"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "just", "prop"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF prop table with no just table", () => {
    expect(wellFormedImage("a.woff", woff(["prop"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "prop"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prop", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "prop"]))).toBeNull();
  });
  it("rejects a prop with no just whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["prop", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["prop", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["prop", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate prop and just tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["prop", "prop", "just"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["just", "prop", "prop"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["just", "just", "prop"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prop", "just", "just"]))).toBeNull();
  });
});
