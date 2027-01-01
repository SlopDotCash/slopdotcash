// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'OS/2' — OS/2 and Windows Metrics Table and
// 'head' — Font Header Table tables): a WOFF file wraps an OpenType font, and the 'OS/2' table (OS/2 and Windows Metrics Table) records the OS/2 and Windows metrics and classification data of the font, and the 'head' table (Font Header Table) records global font information such as unitsPerEm, the font bounding box, and macStyle, so 'OS/2' is meaningful only alongside 'head'.
// A WOFF directory with 'OS/2' but no 'head' supplies OS/2 and Windows metrics for a font with no 'head' table recording its global font information, so it is not a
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

describe("scanner WOFF OS/2 without head (WOFF wraps OpenType; OpenType OS/2/head spec: OS/2 is meaningful only alongside head) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose OS/2 table has its head table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "OS/2"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["OS/2", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "OS/2"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF OS/2 table with no head table", () => {
    expect(wellFormedImage("a.woff", woff(["OS/2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "OS/2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["OS/2", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "OS/2"]))).toBeNull();
  });
  it("rejects a OS/2 with no head whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["OS/2", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["OS/2", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["OS/2", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate OS/2 and head tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["OS/2", "OS/2", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "OS/2", "OS/2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "head", "OS/2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["OS/2", "head", "head"]))).toBeNull();
  });
});
