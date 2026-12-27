// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal WOFF: 44-byte header + two 20-byte table-directory entries +
// two 4-byte tables. The WOFF specification requires the table directory
// entries to be sorted in ascending order by table tag.
const be16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const be32 = (value: number): number[] => [(value >> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const tag = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const woff = (first: string, second: string): Uint8Array => {
  const directoryEnd = 44 + 20 * 2;
  const entry = (name: string, offset: number): number[] => [...tag(name), ...be32(offset), ...be32(4), ...be32(4), ...be32(0)];
  const header = [...tag("wOFF"), ...be32(0x00010000), ...be32(directoryEnd + 8), ...be16(2), ...be16(0), ...new Array<number>(28).fill(0)];
  return new Uint8Array([...header, ...entry(first, directoryEnd), ...entry(second, directoryEnd + 4), 1, 2, 3, 4, 5, 6, 7, 8]);
};

describe('scanner WOFF table directory order (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WOFF as media only when its table directory is sorted by tag", () => {
    expect(wellFormedImage("a.woff", woff("aaaa", "zzzz"))).toBe("woff");
    expect(wellFormedImage("a.woff", woff("zzzz", "aaaa"))).toBeNull();
    expect(wellFormedImage("a.woff", woff("head", "glyf"))).toBeNull();
  });
});
