// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'prep' — CVT Program Table and
// 'fpgm' — Font Program Table tables): a WOFF file wraps an OpenType font, and the 'prep' table (CVT Program Table) contains the TrueType instructions executed whenever the point size or transformation matrix changes, setting up the control value table for hinting at that size, and the 'fpgm' table (Font Program Table) contains the font program executed once when the font is loaded, defining the functions and instruction definitions that the 'prep' program relies on, so 'prep' is meaningful only alongside 'fpgm'.
// A WOFF directory with 'prep' but no 'fpgm' supplies a CVT program for a font with no 'fpgm' table carrying any font program defining the functions it relies on, so it is not a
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

describe("scanner WOFF prep without fpgm (WOFF wraps OpenType; OpenType prep/fpgm spec: prep is meaningful only alongside fpgm) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose prep table has its fpgm table", () => {
    expect(wellFormedImage("a.woff", woff(["fpgm", "prep"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["prep", "fpgm"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "fpgm", "prep"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF prep table with no fpgm table", () => {
    expect(wellFormedImage("a.woff", woff(["prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prep", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "prep"]))).toBeNull();
  });
  it("rejects a prep with no fpgm whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["prep", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["prep", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["prep", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate prep and fpgm tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["prep", "prep", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fpgm", "prep", "prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fpgm", "fpgm", "prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prep", "fpgm", "fpgm"]))).toBeNull();
  });
});
