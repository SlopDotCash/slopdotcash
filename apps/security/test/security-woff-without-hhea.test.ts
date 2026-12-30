// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'hhea' — Horizontal
// Header table): a WOFF file wraps an OpenType font, and 'hhea' is a
// required table in every OpenType font; it is a fixed 36-byte table whose
// final field, numberOfHMetrics, ends at byte 36, so an 'hhea' whose
// original (uncompressed) length is under 36 bytes cannot carry the
// horizontal metrics count the 'hmtx' table is read by. A WOFF directory
// with no 'hhea' states no horizontal layout at all, so neither shape is a
// complete font. For WOFF the original length bounds the table, not the
// compressed length.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0);
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5);
  bytes.splice(18, 2, 0x03, 0xe8);
  return bytes;
};
const body = (tag: string): number[] => (tag === "head" ? header() : tag === "hhea" ? new Array<number>(36).fill(0) : [0, 0, 0, 0]);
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
const woff = (tags: ReadonlyArray<string>): Uint8Array => woffSized(tags.map((tag) => [tag, body(tag)] as const));

describe("scanner WOFF without hhea (WOFF wraps OpenType; OpenType hhea spec: required, fixed 36 bytes ending in numberOfHMetrics) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font beside its required hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "hhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["hhea", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["glyf", "hhea", "head"]))).toBe("woff");
  });
  it("rejects a WOFF font with no hhea table", () => {
    expect(wellFormedImage("a.woff", woff(["head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "name"]))).toBeNull();
  });
  it("rejects an hhea whose original length is shorter than its fixed 36 bytes", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", header()], ["hhea", [0, 0, 0, 0], 35]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", header()], ["hhea", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", header()], ["hhea", [0, 0, 0, 0], 36]]))).toBe("woff");
  });
  it("rejects duplicate hhea tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["head", "hhea", "hhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hhea", "hhea", "head"]))).toBeNull();
  });
});
