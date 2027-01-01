// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'acnt' — Accent Attachment Table and
// 'ankr' — Anchor Point Table tables): a WOFF file wraps an OpenType font, and the 'acnt' table (Accent Attachment Table) defines how accents attach to base glyphs at numbered attachment points, and the 'ankr' table (Anchor Point Table) contains the anchor point coordinates for glyphs that those attachment points refer to, so 'acnt' is meaningful only alongside 'ankr'.
// A WOFF directory with 'acnt' but no 'ankr' supplies accent attachment definitions for a font with no 'ankr' table carrying any anchor point coordinates to attach to, so it is not a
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

describe("scanner WOFF acnt without ankr (WOFF wraps OpenType; OpenType acnt/ankr spec: acnt is meaningful only alongside ankr) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose acnt table has its ankr table", () => {
    expect(wellFormedImage("a.woff", woff(["ankr", "acnt"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["acnt", "ankr"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "ankr", "acnt"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["cmap", "maxp"]))).toBe("woff");
  });
  it("rejects a WOFF acnt table with no ankr table", () => {
    expect(wellFormedImage("a.woff", woff(["acnt"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "acnt"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["acnt", "maxp", "name"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["post", "acnt"]))).toBeNull();
  });
  it("rejects a acnt with no ankr whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["acnt", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["acnt", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["maxp", [0, 0, 0, 0]], ["acnt", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate acnt and ankr tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["acnt", "acnt", "ankr"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["ankr", "acnt", "acnt"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["ankr", "ankr", "acnt"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["acnt", "ankr", "ankr"]))).toBeNull();
  });
});
