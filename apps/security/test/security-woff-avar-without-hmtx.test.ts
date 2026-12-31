// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'avar' — Axis Variations and
// 'hmtx' — Horizontal Metrics tables): a WOFF file wraps an OpenType font, and the 'avar' table (Axis Variations) holds the axis variation data that remaps the variation axis values of the variable font, and the 'hmtx' table (Horizontal Metrics) records the advance widths and left side bearings for the glyphs of that font, so 'avar' is meaningful only alongside 'hmtx'.
// A WOFF directory with 'avar' but no 'hmtx' supplies axis variation data for a font with no 'hmtx' table recording its advance widths and left side bearings, so it is not a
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
  const name = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(pairs.length), ...u16(0)];
  return new Uint8Array([...name, ...new Array<number>(44 - name.length).fill(0), ...entries, ...data]);
};
const woff = (tags: ReadonlyArray<string>): Uint8Array => woffSized(tags.map((tag) => [tag, [0, 0, 0, 0]] as const));

describe("scanner WOFF avar without hmtx (WOFF wraps OpenType; OpenType avar/hmtx spec: avar is meaningful only alongside hmtx) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose avar table has its hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["hmtx", "avar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["avar", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "hmtx", "avar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF avar table with no hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["avar", "head", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "avar"]))).toBeNull();
  });
  it("rejects a avar with no hmtx whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["avar", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["avar", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["avar", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate avar and hmtx tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["avar", "avar", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "avar", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "hmtx", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["avar", "hmtx", "hmtx"]))).toBeNull();
  });
});
