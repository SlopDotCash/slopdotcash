// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'name' — Naming
// table): a WOFF file wraps an OpenType font, and 'name' is a required
// table in every OpenType font; its header is format (uint16), count
// (uint16) and stringOffset (Offset16), so a 'name' whose original
// (uncompressed) length is under 6 bytes cannot carry its own header.
// A WOFF directory with no 'name' states no font naming at all, so
// neither shape is a complete font. For WOFF the original length bounds
// the table, not the compressed length.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0);
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5);
  bytes.splice(18, 2, 0x03, 0xe8);
  return bytes;
};
const body = (tag: string): number[] => (tag === "head" ? header() : tag === "name" ? [0, 0, 0, 0, 0, 6] : [0, 0, 0, 0]);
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

describe("scanner WOFF without name (WOFF wraps OpenType; OpenType name spec: required, 6-byte header of format/count/stringOffset) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font beside its required name table", () => {
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["name", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["glyf", "name", "head"]))).toBe("woff");
  });
  it("rejects a WOFF font with no name table", () => {
    expect(wellFormedImage("a.woff", woff(["head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "head", "hhea"]))).toBeNull();
  });
  it("rejects a name whose original length is shorter than its 6-byte header", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", header()], ["name", [0, 0, 0, 0], 5]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", header()], ["name", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", header()], ["name", [0, 0, 0, 0], 6]]))).toBe("woff");
  });
  it("rejects duplicate name tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["head", "name", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "name", "head"]))).toBeNull();
  });
});
