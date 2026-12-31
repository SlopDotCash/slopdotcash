// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'prep' — CVT Program and
// 'cvt ' — Control Value Table tables): a WOFF file wraps an OpenType font, and the 'prep' table (CVT Program) holds the instructions executed whenever the font or point size changes, and those instructions read and write the control values stored in the 'cvt ' table (Control Value Table), so 'prep' is meaningful only alongside 'cvt '.
// A WOFF directory with 'prep' but no 'cvt ' runs a CVT program against control values that are stored nowhere, so it is not a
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

describe("scanner WOFF prep without cvt (WOFF wraps OpenType; OpenType prep/cvt spec: prep is meaningful only alongside cvt) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose prep table has its cvt table", () => {
    expect(wellFormedImage("a.woff", woff(["cvt ", "prep"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["prep", "cvt "]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "cvt ", "prep"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF prep table with no cvt table", () => {
    expect(wellFormedImage("a.woff", woff(["prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prep", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "prep"]))).toBeNull();
  });
  it("rejects a prep with no cvt whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["prep", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["prep", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["prep", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate prep and cvt tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["prep", "prep", "cvt "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cvt ", "prep", "prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cvt ", "cvt ", "prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prep", "cvt ", "cvt "]))).toBeNull();
  });
});
