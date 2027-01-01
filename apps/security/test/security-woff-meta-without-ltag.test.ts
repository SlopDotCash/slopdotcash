// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'meta' — Metadata Table and
// 'ltag' — Language Tag Table tables): a WOFF file wraps an OpenType font, and the 'meta' table (Metadata Table) records font metadata such as the design languages the font supports, and the 'ltag' table (Language Tag Table) defines the language tags those design-language entries reference, so 'meta' is meaningful only alongside 'ltag'.
// A WOFF directory with 'meta' but no 'ltag' supplies font metadata for a font with no 'ltag' table defining the language tags it references, so it is not a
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

describe("scanner WOFF meta without ltag (WOFF wraps OpenType; OpenType meta/ltag spec: meta is meaningful only alongside ltag) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose meta table has its ltag table", () => {
    expect(wellFormedImage("a.woff", woff(["ltag", "meta"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["meta", "ltag"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "ltag", "meta"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF meta table with no ltag table", () => {
    expect(wellFormedImage("a.woff", woff(["meta"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "meta"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["meta", "maxp", "post"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["cmap", "meta"]))).toBeNull();
  });
  it("rejects a meta with no ltag whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["meta", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["meta", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["meta", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate meta and ltag tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["meta", "meta", "ltag"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["ltag", "meta", "meta"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["ltag", "ltag", "meta"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["meta", "ltag", "ltag"]))).toBeNull();
  });
});
