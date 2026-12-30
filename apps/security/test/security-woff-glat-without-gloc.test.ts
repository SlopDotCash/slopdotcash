// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'Glat' — Glyph Attributes and
// 'Gloc' — Glyph Location tables): a WOFF file wraps an OpenType font, and the 'Glat' table (Glyph Attributes) holds the glyph attribute values that the 'Gloc' table (Glyph Location) locates glyph by glyph, so 'Glat' is meaningful only alongside 'Gloc' to say which attributes belong to which glyph.
// A WOFF directory with 'Glat' but no 'Gloc' holds glyph attribute values that nothing locates by glyph, so it is not a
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

describe("scanner WOFF Glat without Gloc (WOFF wraps OpenType; OpenType Glat/Gloc spec: Glat is meaningful only alongside Gloc) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose Glat table has its Gloc table", () => {
    expect(wellFormedImage("a.woff", woff(["Gloc", "Glat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Glat", "Gloc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "Gloc", "Glat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Gloc", "head"]))).toBe("woff");
  });
  it("rejects a WOFF Glat table with no Gloc table", () => {
    expect(wellFormedImage("a.woff", woff(["Glat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "Glat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Glat", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "Glat"]))).toBeNull();
  });
  it("rejects a Glat with no Gloc whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Glat", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Glat", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Glat", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate Glat and Gloc tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["Glat", "Glat", "Gloc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Gloc", "Glat", "Glat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Gloc", "Gloc", "Glat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Glat", "Gloc", "Gloc"]))).toBeNull();
  });
});
