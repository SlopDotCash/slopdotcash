// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'hhea' — Horizontal Header and
// 'hmtx' — Horizontal Metrics tables): a WOFF file wraps an OpenType font, and the 'hhea' table (Horizontal Header) declares numberOfHMetrics, the count of horizontal metric entries, and those advance-width and left-side-bearing entries are stored in the 'hmtx' table (Horizontal Metrics), so 'hhea' is meaningful only alongside 'hmtx'.
// A WOFF directory with 'hhea' but no 'hmtx' declares a count of horizontal metric entries that are not there, so it is not a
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

describe("scanner WOFF hhea without hmtx (WOFF wraps OpenType; OpenType hhea/hmtx spec: hhea is meaningful only alongside hmtx) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose hhea table has its hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["hmtx", "hhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["hhea", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "hmtx", "hhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF hhea table with no hmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["hhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "hhea"]))).toBeNull();
  });
  it("rejects a hhea with no hmtx whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["hhea", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["hhea", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["hhea", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate hhea and hmtx tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["hhea", "hhea", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "hhea", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx", "hmtx", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "hmtx", "hmtx"]))).toBeNull();
  });
});
