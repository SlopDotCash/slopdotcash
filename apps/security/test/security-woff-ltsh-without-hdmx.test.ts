// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF — Web Open Font Format; OpenType 'LTSH' — Linear Threshold and
// 'hdmx' — Horizontal Device Metrics tables): a WOFF file wraps an OpenType font, and the 'LTSH' table (Linear Threshold) holds, for each glyph, the ppem threshold above which its advance width scales linearly, and the 'hdmx' table (Horizontal Device Metrics) holds the device-specific advance widths at specific ppem sizes that those thresholds qualify, so 'LTSH' is meaningful only alongside 'hdmx'.
// A WOFF directory with 'LTSH' but no 'hdmx' sets linearity thresholds for device advance widths that are recorded nowhere, so it is not a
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

describe("scanner WOFF LTSH without hdmx (WOFF wraps OpenType; OpenType LTSH/hdmx spec: LTSH is meaningful only alongside hdmx) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF font whose LTSH table has its hdmx table", () => {
    expect(wellFormedImage("a.woff", woff(["hdmx", "LTSH"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["LTSH", "hdmx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "hdmx", "LTSH"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "name"]))).toBe("woff");
  });
  it("rejects a WOFF LTSH table with no hdmx table", () => {
    expect(wellFormedImage("a.woff", woff(["LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["LTSH", "name", "head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["name", "LTSH"]))).toBeNull();
  });
  it("rejects a LTSH with no hdmx whatever its original length", () => {
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["LTSH", [], 0]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["LTSH", [0], 1]]))).toBeNull();
    expect(wellFormedImage("a.woff", woffSized([["head", [0, 0, 0, 0]], ["LTSH", [0, 0], 2]]))).toBeNull();
  });
  it("rejects duplicate LTSH and hdmx tags in either order", () => {
    expect(wellFormedImage("a.woff", woff(["LTSH", "LTSH", "hdmx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hdmx", "LTSH", "LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hdmx", "hdmx", "LTSH"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["LTSH", "hdmx", "hdmx"]))).toBeNull();
  });
});
