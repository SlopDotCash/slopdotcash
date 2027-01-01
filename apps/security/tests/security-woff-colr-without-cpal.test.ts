// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF - Web Open Font Format; OpenType 'COLR' and
// 'CPAL' tables): Per OpenType, the 'COLR' (Color) table defines color glyphs as layers referencing palette entries in the 'CPAL' (Color Palette) table, so a font carrying 'COLR' is meaningful only alongside 'CPAL'. A WOFF directory with 'COLR' but no 'CPAL' has color glyphs with no palette to resolve them against.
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

describe("scanner WOFF COLR without CPAL (WOFF wraps OpenType; OpenType COLR/CPAL spec: COLR is meaningful only alongside CPAL) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose COLR table has its CPAL table", () => {
    expect(wellFormedImage("a.woff", woff(["CPAL", "COLR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["COLR", "CPAL"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "CPAL", "COLR"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "CPAL"]))).toBe("woff");
  });
  it("rejects a WOFF COLR table with no CPAL table", () => {
    expect(wellFormedImage("a.woff", woff(["COLR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "COLR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["COLR", "COLR", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "COLR"]))).toBeNull();
  });
  it("rejects a COLR with no CPAL whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["COLR", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["COLR", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["COLR", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate COLR and CPAL tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["COLR", "COLR", "CPAL"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CPAL", "COLR", "COLR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CPAL", "CPAL", "COLR"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["COLR", "CPAL", "CPAL"]))).toBeNull();
  });
});
