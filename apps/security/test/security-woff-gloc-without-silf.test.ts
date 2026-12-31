// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'Gloc' — Graphite Glyph Locations and
// 'Silf' — Graphite Shaping tables): a WOFF file wraps an OpenType font, and the 'Gloc' table (Graphite Glyph Locations) indexes the glyph attributes used by the Graphite shaping rules in the 'Silf' table (Graphite Shaping), so 'Gloc' is meaningful only alongside 'Silf'.
// A WOFF directory with 'Gloc' but no 'Silf' indexes glyph attributes for Graphite shaping rules that do not exist, so it is not a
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

describe("scanner WOFF Gloc without Silf (WOFF wraps OpenType; OpenType Gloc/Silf spec: Gloc is meaningful only alongside Silf) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose Gloc table has its Silf table", () => {
    expect(wellFormedImage("a.woff", woff(["Silf", "Gloc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Gloc", "Silf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "Silf", "Gloc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Silf", "head"]))).toBe("woff");
  });
  it("rejects a WOFF Gloc table with no Silf table", () => {
    expect(wellFormedImage("a.woff", woff(["Gloc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "Gloc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Gloc", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "Gloc"]))).toBeNull();
  });
  it("rejects a Gloc with no Silf whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Gloc", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Gloc", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["Gloc", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate Gloc and Silf tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["Gloc", "Gloc", "Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Silf", "Gloc", "Gloc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Silf", "Silf", "Gloc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Gloc", "Silf", "Silf"]))).toBeNull();
  });
});
