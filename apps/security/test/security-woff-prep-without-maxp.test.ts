// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'prep' — CVT Program and
// 'maxp' — Maximum Profile tables): a WOFF file wraps an OpenType font, and the 'prep' table (CVT Program) holds TrueType instructions executed whenever the font size or transformation matrix changes, whose execution limits, including the maximum stack elements, storage area, and twilight points, are declared in the 'maxp' table (Maximum Profile) that every OpenType font must carry, so 'prep' is meaningful only alongside 'maxp'.
// A WOFF directory with 'prep' but no 'maxp' carries CVT-program instructions whose execution limits are not declared anywhere, so it is not a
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

describe("scanner WOFF prep without maxp (WOFF wraps OpenType; OpenType prep/maxp spec: prep is meaningful only alongside maxp) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose prep table has its maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["maxp", "prep"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["prep", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp", "prep"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF prep table with no maxp table", () => {
    expect(wellFormedImage("a.woff", woff(["prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prep", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "prep"]))).toBeNull();
  });
  it("rejects a prep with no maxp whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["prep", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["prep", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["prep", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate prep and maxp tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["prep", "prep", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "prep", "prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "maxp", "prep"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["prep", "maxp", "maxp"]))).toBeNull();
  });
});
