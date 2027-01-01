// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'avar' — Axis Variations Table and
// 'STAT' — Style Attributes Table tables): a WOFF file wraps an OpenType font, and the 'avar' table (Axis Variations Table) maps normalized coordinates along the variation axes of the font, and the 'STAT' table (Style Attributes Table) records the design axes and axis values that name that variation space, so 'avar' is meaningful only alongside 'STAT'.
// A WOFF directory with 'avar' but no 'STAT' supplies axis coordinate mapping for a font with no 'STAT' table recording its design axes and axis values, so it is not a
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

describe("scanner WOFF avar without STAT (WOFF wraps OpenType; OpenType avar/STAT spec: avar is meaningful only alongside STAT) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose avar table has its STAT table", () => {
    expect(wellFormedImage("a.woff", woff(["STAT", "avar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["avar", "STAT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "STAT", "avar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF avar table with no STAT table", () => {
    expect(wellFormedImage("a.woff", woff(["avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["avar", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "avar"]))).toBeNull();
  });
  it("rejects a avar with no STAT whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["avar", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["avar", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["avar", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate avar and STAT tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["avar", "avar", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "avar", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["STAT", "STAT", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["avar", "STAT", "STAT"]))).toBeNull();
  });
});
