// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'avar' — Axis Variations and
// 'fvar' — Font Variations tables): a WOFF file wraps an OpenType font, and the 'avar' table (Axis Variations) holds one segment map for each variation axis of a variable font, and those axes are declared by the 'fvar' table (Font Variations), so 'avar' is meaningful only alongside 'fvar'.
// A WOFF directory with 'avar' but no 'fvar' states axis segment maps for variation axes that are declared nowhere, so it is not a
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

describe("scanner WOFF avar without fvar (WOFF wraps OpenType; OpenType avar/fvar spec: avar is meaningful only alongside fvar) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose avar table has its fvar table", () => {
    expect(wellFormedImage("a.woff", woff(["fvar", "avar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["avar", "fvar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "fvar", "avar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF avar table with no fvar table", () => {
    expect(wellFormedImage("a.woff", woff(["avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["avar", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "avar"]))).toBeNull();
  });
  it("rejects an avar with no fvar whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["avar", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["avar", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["avar", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate avar and fvar tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["avar", "avar", "fvar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fvar", "avar", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fvar", "fvar", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["avar", "fvar", "fvar"]))).toBeNull();
  });
});
