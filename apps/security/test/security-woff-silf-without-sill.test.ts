// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'Silf' — Graphite Shaping Table and
// 'Sill' — Graphite Language Table tables): a WOFF file wraps an OpenType font, and the 'Silf' table (Graphite Shaping Table) contains the Graphite shaping rules for the font, and the 'Sill' table (Graphite Language Table) records the language-specific feature settings those shaping rules are applied under, so 'Silf' is meaningful only alongside 'Sill'.
// A WOFF directory with 'Silf' but no 'Sill' supplies Graphite shaping rules for a font with no 'Sill' table holding the language settings they are applied under, so it is not a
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

describe("scanner WOFF Silf without Sill (WOFF wraps OpenType; OpenType Silf/Sill spec: Silf is meaningful only alongside Sill) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose Silf table has its Sill table", () => {
    expect(wellFormedImage("a.woff", woff(["Sill", "Silf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Silf", "Sill"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "Sill", "Silf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF Silf table with no Sill table", () => {
    expect(wellFormedImage("a.woff", woff(["Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Silf", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "Silf"]))).toBeNull();
  });
  it("rejects a Silf with no Sill whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Silf", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Silf", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Silf", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate Silf and Sill tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["Silf", "Silf", "Sill"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Sill", "Silf", "Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Sill", "Sill", "Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Silf", "Sill", "Sill"]))).toBeNull();
  });
});
