// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'hmtx' — Horizontal Metrics and
// 'hhea' — Horizontal Header tables): a WOFF file wraps an OpenType font, and the 'hmtx' table (Horizontal Metrics) holds one long horizontal metric record per glyph advance, and how many of those records it holds is declared by the numberOfHMetrics field of the 'hhea' table (Horizontal Header), so 'hmtx' is meaningful only alongside 'hhea'.
// A WOFF directory with 'hmtx' but no 'hhea' states horizontal metrics whose record count is declared nowhere, so it is not a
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

describe("scanner WOFF hmtx without hhea (WOFF wraps OpenType; OpenType hmtx/hhea spec: hmtx is meaningful only alongside hhea) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose hmtx table has its hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["hhea", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["hmtx", "hhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "hhea", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF hmtx table with no hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["hmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "hmtx"]))).toBeNull();
  });
  it("rejects an hmtx with no hhea whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["hmtx", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["hmtx", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["hmtx", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate hmtx and hhea tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["hmtx", "hmtx", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "hmtx", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "hhea", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "hhea", "hhea"]))).toBeNull();
  });
});
