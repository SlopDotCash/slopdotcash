// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'fpgm' — Font Program and
// 'cvt ' — Control Value Table tables): a WOFF file wraps an OpenType font, and the 'fpgm' table (Font Program) holds the instructions executed once when the font is first loaded, and those instructions read and write the control values stored in the 'cvt ' table (Control Value Table), so 'fpgm' is meaningful only alongside 'cvt '.
// A WOFF directory with 'fpgm' but no 'cvt ' runs a font program against control values that are stored nowhere, so it is not a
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

describe("scanner WOFF fpgm without cvt (WOFF wraps OpenType; OpenType fpgm/cvt spec: fpgm is meaningful only alongside cvt) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose fpgm table has its cvt table", () => {
    expect(wellFormedImage("a.woff", woff(["cvt ", "fpgm"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["fpgm", "cvt "]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "cvt ", "fpgm"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF fpgm table with no cvt table", () => {
    expect(wellFormedImage("a.woff", woff(["fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fpgm", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "fpgm"]))).toBeNull();
  });
  it("rejects a fpgm with no cvt whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["fpgm", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["fpgm", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["fpgm", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate fpgm and cvt tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["fpgm", "fpgm", "cvt "]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cvt ", "fpgm", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cvt ", "cvt ", "fpgm"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fpgm", "cvt ", "cvt "]))).toBeNull();
  });
});
