// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'EBSC' — Embedded Bitmap Scaling and
// 'EBLC' — Embedded Bitmap Location tables): a WOFF file wraps an OpenType font, and the 'EBSC' table (Embedded Bitmap Scaling) holds scaling records for embedded bitmap strikes, and those strikes are declared by the 'EBLC' table (Embedded Bitmap Location), so 'EBSC' is meaningful only alongside 'EBLC'.
// A WOFF directory with 'EBSC' but no 'EBLC' states embedded bitmap scaling for strikes that are not declared, so it is not a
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

describe("scanner WOFF EBSC without EBLC (WOFF wraps OpenType; OpenType EBSC/EBLC spec: EBSC is meaningful only alongside EBLC) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose EBSC table has its EBLC table", () => {
    expect(wellFormedImage("a.woff", woff(["EBLC", "EBSC"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["EBSC", "EBLC"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "EBLC", "EBSC"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["CFF ", "head"]))).toBe("woff");
  });
  it("rejects a WOFF EBSC table with no EBLC table", () => {
    expect(wellFormedImage("a.woff", woff(["EBSC"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "EBSC"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBSC", "maxp", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["CFF ", "EBSC"]))).toBeNull();
  });
  it("rejects an EBSC with no EBLC whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBSC", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBSC", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["EBSC", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate EBSC and EBLC tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["EBSC", "EBSC", "EBLC"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBLC", "EBSC", "EBSC"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBLC", "EBLC", "EBSC"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["EBSC", "EBLC", "EBLC"]))).toBeNull();
  });
});
