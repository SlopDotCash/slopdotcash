// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A WOFF wraps an sfnt font, whose global header is the 'head' table (or
// 'bhed' for bitmap fonts) -- the same table the sfnt check requires at
// at least 12 bytes. In WOFF the stored length may be compressed, so the
// header size is the directory entry's origLength, not its compLength.
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const align4 = (value: number): number => Math.ceil(value / 4) * 4;

// Each entry is [tag, compLength, origLength]; stored data is compLength
// zero bytes, padded to a 4-byte boundary like a real WOFF table.
const woff = (entries: ReadonlyArray<readonly [string, number, number]>): Uint8Array => {
  const directoryEnd = 44 + 20 * entries.length;
  let offset = directoryEnd;
  const directory: number[] = [];
  const data: number[] = [];
  for (const [tag, compLength, origLength] of entries) {
    directory.push(...ascii(tag), ...u32(offset), ...u32(compLength), ...u32(origLength), ...u32(0));
    data.push(...new Array<number>(align4(compLength)).fill(0));
    offset += align4(compLength);
  }
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(entries.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...directory, ...data]);
};

describe('scanner woff without head (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a WOFF carrying its font header", () => {
    expect(wellFormedImage("a.woff", woff([["head", 54, 54]]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff([["STAT", 4, 4], ["bhed", 54, 54]]))).toBe("woff");
    // Compressed head: stored shorter than origLength still counts.
    expect(wellFormedImage("a.woff", woff([["head", 10, 54]]))).toBe("woff");
  });
  it("rejects a WOFF with no head or bhed table", () => {
    expect(wellFormedImage("a.woff", woff([["STAT", 4, 4]]))).toBeNull();
    expect(wellFormedImage("a.woff", woff([["STAT", 4, 4], ["name", 4, 4]]))).toBeNull();
    expect(wellFormedImage("a.woff", woff([["head", 4, 4]]))).toBeNull();
  });
});
