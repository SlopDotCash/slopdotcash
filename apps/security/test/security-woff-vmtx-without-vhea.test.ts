// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'vmtx' — Vertical Metrics and
// 'vhea' — Vertical Header tables): a WOFF file wraps an OpenType font, and the 'vmtx' table (Vertical Metrics) holds one long vertical metric record per glyph advance, and how many of those records it holds is declared by the numberOfVMetrics field of the 'vhea' table (Vertical Header), so 'vmtx' is meaningful only alongside 'vhea'.
// A WOFF directory with 'vmtx' but no 'vhea' states vertical metrics whose record count is declared nowhere, so it is not a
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

describe("scanner WOFF vmtx without vhea (WOFF wraps OpenType; OpenType vmtx/vhea spec: vmtx is meaningful only alongside vhea) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose vmtx table has its vhea table", () => {
    expect(wellFormedImage("a.woff", woff(["vhea", "vmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["vmtx", "vhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "vhea", "vmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF vmtx table with no vhea table", () => {
    expect(wellFormedImage("a.woff", woff(["vmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "vmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vmtx", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "vmtx"]))).toBeNull();
  });
  it("rejects an vmtx with no vhea whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["vmtx", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["vmtx", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["vmtx", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate vmtx and vhea tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["vmtx", "vmtx", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vhea", "vmtx", "vmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vhea", "vhea", "vmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vmtx", "vhea", "vhea"]))).toBeNull();
  });
});
