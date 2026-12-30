// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'EBDT' — Embedded Bitmap Data and
// 'EBLC' — Embedded Bitmap Location tables): a WOFF file wraps an OpenType font, and the 'EBDT' table (Embedded Bitmap Data) holds the bitmap data for embedded-bitmap glyphs, and the strikes and glyph ranges that locate that data are declared by the 'EBLC' table (Embedded Bitmap Location), so 'EBDT' is meaningful only alongside 'EBLC'.
// A WOFF directory with 'EBDT' but no 'EBLC' states embedded bitmap data that no strike or glyph range locates, so it is not a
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

describe("scanner WOFF EBDT without EBLC (WOFF wraps OpenType; OpenType EBDT/EBLC spec: EBDT is meaningful only alongside EBLC) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose EBDT table has its EBLC table", () => {
    expect(wellFormedImage("a.woff", woff(["EBLC", "EBDT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["EBDT", "EBLC"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "EBLC", "EBDT"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF EBDT table with no EBLC table", () => {
    expect(wellFormedImage("a.woff", woff(["EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBDT", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "EBDT"]))).toBeNull();
  });
  it("rejects an EBDT with no EBLC whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBDT", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBDT", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBDT", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate EBDT and EBLC tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["EBDT", "EBDT", "EBLC"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBLC", "EBDT", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBLC", "EBLC", "EBDT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBDT", "EBLC", "EBLC"]))).toBeNull();
  });
});
