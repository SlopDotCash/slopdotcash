// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'fdsc' — Font Descriptor and
// 'name' — Naming tables): a WOFF file wraps an OpenType font, and the 'fdsc' table (Font Descriptor) describes a font by descriptor tags, and every descriptor value it gives is a name ID that resolves to a string in the 'name' table (Naming), so 'fdsc' is meaningful only alongside 'name'.
// A WOFF directory with 'fdsc' but no 'name' gives font descriptor values as name IDs that resolve to nothing, so it is not a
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

describe("scanner WOFF fdsc without name (WOFF wraps OpenType; OpenType fdsc/name spec: fdsc is meaningful only alongside name) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose fdsc table has its name table", () => {
    expect(wellFormedImage("a.woff", woff(["name", "fdsc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["fdsc", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name", "fdsc"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["name", "head"]))).toBe("woff");
  });
  it("rejects a WOFF fdsc table with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fdsc", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "fdsc"]))).toBeNull();
  });
  it("rejects a fdsc with no name whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["fdsc", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["fdsc", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["fdsc", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate fdsc and name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["fdsc", "fdsc", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "fdsc", "fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "fdsc"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["fdsc", "name", "name"]))).toBeNull();
  });
});
