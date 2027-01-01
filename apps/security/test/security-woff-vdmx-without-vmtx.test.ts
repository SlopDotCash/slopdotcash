// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'VDMX' — Vertical Device Metrics Table and
// 'vmtx' — Vertical Metrics Table tables): a WOFF file wraps an OpenType font, and the 'VDMX' table (Vertical Device Metrics Table) holds device-specific vertical metrics adjustments for specific pixel-per-em sizes, and the 'vmtx' table (Vertical Metrics Table) holds the per-glyph vertical metrics those adjustments adjust, so 'VDMX' is meaningful only alongside 'vmtx'.
// A WOFF directory with 'VDMX' but no 'vmtx' supplies device-specific vertical metrics adjustments for a font with no 'vmtx' table holding the per-glyph vertical metrics they adjust, so it is not a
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

describe("scanner WOFF VDMX without vmtx (WOFF wraps OpenType; OpenType VDMX/vmtx spec: VDMX is meaningful only alongside vmtx) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose VDMX table has its vmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["vmtx", "VDMX"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["VDMX", "vmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "vmtx", "VDMX"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF VDMX table with no vmtx table", () => {
    expect(wellFormedImage("a.woff", woff(["VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "VDMX"]))).toBeNull();
  });
  it("rejects a VDMX with no vmtx whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VDMX", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VDMX", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["VDMX", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate VDMX and vmtx tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["VDMX", "VDMX", "vmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vmtx", "VDMX", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vmtx", "vmtx", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "vmtx", "vmtx"]))).toBeNull();
  });
});
