// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'fpgm' — Font Program Table and
// 'prep' — CVT Program Table tables): a WOFF file wraps an OpenType font, and the 'fpgm' table (Font Program Table) contains the font program executed once when the font is loaded, defining the functions and instruction definitions used for hinting, and the 'prep' table (CVT Program Table) contains the instructions executed whenever the point size or transformation matrix changes that set up the control value table and invoke those definitions at each size, so 'fpgm' is meaningful only alongside 'prep'.
// A WOFF directory with 'fpgm' but no 'prep' supplies a font program for a font with no 'prep' table carrying any CVT program to invoke its definitions at each point size, so it is not a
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

describe("scanner WOFF fpgm without prep (WOFF wraps OpenType; OpenType fpgm/prep spec: fpgm is meaningful only alongside prep) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose fpgm table has its prep table", () => {
    expect(wellFormedImage("a.woff", woff(["prep", "fpgm"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["fpgm", "prep"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "prep", "fpgm"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF fpgm table with no prep table", () => {
    expect(wellFormedImage("a.woff", woff(["fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fpgm", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "fpgm"]))).toBeNull();
  });
  it("rejects a fpgm with no prep whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fpgm", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fpgm", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["fpgm", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate fpgm and prep tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["fpgm", "fpgm", "prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prep", "fpgm", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prep", "prep", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fpgm", "prep", "prep"]))).toBeNull();
  });
});
