// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'ankr' — Anchor Point Table and
// 'acnt' — Accent Attachment Table tables): a WOFF file wraps an OpenType font, and the 'ankr' table (Anchor Point Table) holds the anchor point coordinates used to attach accents to base glyphs, and the 'acnt' table (Accent Attachment Table) describes that accent attachment, referencing those anchor points to position each accent, so 'ankr' is meaningful only alongside 'acnt'.
// A WOFF directory with 'ankr' but no 'acnt' supplies anchor point coordinates for a font with no 'acnt' table describing the accent attachment that uses them, so it is not a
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

describe("scanner WOFF ankr without acnt (WOFF wraps OpenType; OpenType ankr/acnt spec: ankr is meaningful only alongside acnt) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose ankr table has its acnt table", () => {
    expect(wellFormedImage("a.woff", woff(["acnt", "ankr"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["ankr", "acnt"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "acnt", "ankr"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "glyf"]))).toBe("woff");
  });
  it("rejects a WOFF ankr table with no acnt table", () => {
    expect(wellFormedImage("a.woff", woff(["ankr"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "ankr"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["ankr", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "ankr"]))).toBeNull();
  });
  it("rejects a ankr with no acnt whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["ankr", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["ankr", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["ankr", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate ankr and acnt tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["ankr", "ankr", "acnt"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["acnt", "ankr", "ankr"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["acnt", "acnt", "ankr"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["ankr", "acnt", "acnt"]))).toBeNull();
  });
});
