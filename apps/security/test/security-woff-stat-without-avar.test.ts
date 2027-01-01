// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'stat' — Style Attributes Table and
// 'avar' — Axis Variation Table tables): a WOFF file wraps an OpenType font, and the 'stat' table (Style Attributes Table) describes the design axes and axis values of a variable font, and the 'avar' table (Axis Variation Table) provides the axis variation mapping that maps coordinates along those axes, so 'stat' axis descriptions are meaningful only alongside 'avar'.
// A WOFF directory with 'stat' but no 'avar' describes design axes for a font with no 'avar' table mapping coordinates along those axes, so it is not a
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

describe("scanner WOFF stat without avar (WOFF wraps OpenType; OpenType stat/avar spec: stat is meaningful only alongside avar) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose stat table has its avar table", () => {
    expect(wellFormedImage("a.woff", woff(["avar", "stat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["stat", "avar"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "avar", "stat"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF stat table with no avar table", () => {
    expect(wellFormedImage("a.woff", woff(["stat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "stat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["stat", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["gasp", "stat"]))).toBeNull();
  });
  it("rejects a stat with no avar whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["stat", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["stat", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["stat", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate stat and avar tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["stat", "stat", "avar"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["avar", "stat", "stat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["avar", "avar", "stat"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["stat", "avar", "avar"]))).toBeNull();
  });
});
