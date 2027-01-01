// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; Apple AAT 'just' — Justification Table and
// 'prop' — Glyph Properties Table tables): a WOFF file wraps an OpenType font, and the 'just' table (Justification Table) contains the justification information used to adjust glyph spacing when text is justified, organised by the justification classes of the glyphs it applies to, and the 'prop' table (Glyph Properties Table) carries the glyph properties, including the justification class of each glyph, that those justification entries are keyed by, so 'just' is meaningful only alongside 'prop'.
// A WOFF directory with 'just' but no 'prop' supplies justification information for a font with no 'prop' table carrying any glyph properties or justification classes for it to apply to, so it is not a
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

describe("scanner WOFF just without prop (WOFF wraps OpenType; Apple AAT just/prop spec: just is meaningful only alongside prop) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose just table has its prop table", () => {
    expect(wellFormedImage("a.woff", woff(["prop", "just"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["just", "prop"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "prop", "just"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF just table with no prop table", () => {
    expect(wellFormedImage("a.woff", woff(["just"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "just"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["just", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "just"]))).toBeNull();
  });
  it("rejects a just with no prop whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["just", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["just", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["just", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate just and prop tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["just", "just", "prop"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prop", "just", "just"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prop", "prop", "just"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["just", "prop", "prop"]))).toBeNull();
  });
});
