// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'hdmx' — Horizontal Device Metrics Table and
// 'VDMX' — Vertical Device Metrics Table tables): a WOFF file wraps an OpenType font, and the 'hdmx' table (Horizontal Device Metrics Table) records precomputed horizontal advance widths for specific pixel-per-em sizes, and the 'VDMX' table (Vertical Device Metrics Table) records the precomputed vertical metrics for those same pixel-per-em sizes, so 'hdmx' size-specific horizontal widths are meaningful only alongside 'VDMX'.
// A WOFF directory with 'hdmx' but no 'VDMX' defines size-specific horizontal widths for a font with no 'VDMX' table whose vertical metrics could complete the device metrics at those sizes, so it is not a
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

describe("scanner WOFF hdmx without VDMX (WOFF wraps OpenType; OpenType hdmx/VDMX spec: hdmx is meaningful only alongside VDMX) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose hdmx table has its VDMX table", () => {
    expect(wellFormedImage("a.woff", woff(["VDMX", "hdmx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["hdmx", "VDMX"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "VDMX", "hdmx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "head"]))).toBe("woff");
  });
  it("rejects a WOFF hdmx table with no VDMX table", () => {
    expect(wellFormedImage("a.woff", woff(["hdmx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "hdmx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hdmx", "head", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "hdmx"]))).toBeNull();
  });
  it("rejects a hdmx with no VDMX whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["hdmx", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["hdmx", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["hdmx", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate hdmx and VDMX tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["hdmx", "hdmx", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "hdmx", "hdmx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "VDMX", "hdmx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hdmx", "VDMX", "VDMX"]))).toBeNull();
  });
});
