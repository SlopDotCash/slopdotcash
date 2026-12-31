// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'Silf' — Graphite Layout and
// 'Glat' — Glyph Attributes tables): a WOFF file wraps an OpenType font, and the 'Silf' table (Graphite Layout) holds Graphite shaping rules that reference the per-glyph attributes stored in the 'Glat' table (Glyph Attributes), so 'Silf' is meaningful only alongside 'Glat'.
// A WOFF directory with 'Silf' but no 'Glat' runs shaping rules over glyph attributes that are not stored anywhere, so it is not a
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

describe("scanner WOFF Silf without Glat (WOFF wraps OpenType; OpenType Silf/Glat spec: Silf is meaningful only alongside Glat) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose Silf table has its Glat table", () => {
    expect(wellFormedImage("a.woff", woff(["Glat", "Silf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Silf", "Glat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "Glat", "Silf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF Silf table with no Glat table", () => {
    expect(wellFormedImage("a.woff", woff(["Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Silf", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "Silf"]))).toBeNull();
  });
  it("rejects a Silf with no Glat whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Silf", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Silf", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Silf", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate Silf and Glat tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["Silf", "Silf", "Glat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Glat", "Silf", "Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Glat", "Glat", "Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Silf", "Glat", "Glat"]))).toBeNull();
  });
});
