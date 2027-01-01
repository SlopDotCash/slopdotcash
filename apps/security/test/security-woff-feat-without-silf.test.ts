// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'Feat' — Graphite Feature Table and
// 'Silf' — Graphite Silf Table tables): a WOFF file wraps an OpenType font, and the 'Feat' table (Graphite Feature Table) defines the Graphite features, feature settings and labels a font exposes, and the 'Silf' table (Graphite Silf Table) is the main Graphite table carrying the shaping rules and feature references that use those features, so 'Feat' is meaningful only alongside 'Silf'.
// A WOFF directory with 'Feat' but no 'Silf' supplies Graphite feature definitions for a font with no 'Silf' table carrying any Graphite shaping rules to use them, so it is not a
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

describe("scanner WOFF Feat without Silf (WOFF wraps OpenType; OpenType Feat/Silf spec: Feat is meaningful only alongside Silf) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose Feat table has its Silf table", () => {
    expect(wellFormedImage("a.woff", woff(["Silf", "Feat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["Feat", "Silf"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "Silf", "Feat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF Feat table with no Silf table", () => {
    expect(wellFormedImage("a.woff", woff(["Feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "Feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Feat", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "Feat"]))).toBeNull();
  });
  it("rejects a Feat with no Silf whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Feat", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Feat", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["Feat", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate Feat and Silf tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["Feat", "Feat", "Silf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Silf", "Feat", "Feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Silf", "Silf", "Feat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["Feat", "Silf", "Silf"]))).toBeNull();
  });
});
