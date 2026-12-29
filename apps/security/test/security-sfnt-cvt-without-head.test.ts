// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'cvt ' control values are FWORDs in font design units, scaled by
// unitsPerEm in 'head' (bitmap variant 'bhed', same layout), a fixed
// 54-byte table; a 'cvt ' font with no full 'head' / 'bhed' has control
// values with no scale.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "head:53"/"head:12" truncate the 54-byte table; "head:c" stores 32
// compressed bytes for a 54-byte original (WOFF only); "cvt " holds
// FWORD control values (100, 50).
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed"
    ? header()
    : tag === "head:53"
      ? header().slice(0, 53)
      : tag === "head:12"
        ? header().slice(0, 12)
        : tag === "head:c"
          ? header().slice(0, 32)
          : tag === "cvt "
            ? [0, 100, 0, 50]
            : [0, 1, 0, 1, 0, 0, 0, 0];
const name = (tag: string): string => tag.split(":")[0] ?? tag;
const origLength = (tag: string): number => (tag === "head:c" ? 54 : body(tag).length);
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const align4 = (value: number): number => Math.ceil(value / 4) * 4;

const sfnt = (tags: ReadonlyArray<string>): Uint8Array => {
  const directoryEnd = 12 + 16 * tags.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const tag of tags) {
    const table = body(tag);
    entries.push(...ascii(name(tag)), ...u32(0), ...u32(offset), ...u32(table.length));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  return new Uint8Array([...u32(0x00010000), ...u16(tags.length), 0, 0, 0, 0, 0, 0, ...entries, ...data]);
};

const woff = (tags: ReadonlyArray<string>): Uint8Array => {
  const directoryEnd = 44 + 20 * tags.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const tag of tags) {
    const table = body(tag);
    entries.push(...ascii(name(tag)), ...u32(offset), ...u32(table.length), ...u32(origLength(tag)), ...u32(0));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  const total = offset;
  const headerBytes = [...u32(0x774f4646), ...u32(0x00010000), ...u32(total), ...u16(tags.length), ...u16(0), ...u32(total), ...u16(1), ...u16(0), ...new Array<number>(20).fill(0)];
  return new Uint8Array([...headerBytes, ...entries, ...data]);
};

describe("sfnt cvt without head", () => {
  it("admits cvt with a full head or bhed, in either order", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "cvt "]))).toBe("sfnt");
    expect(wellFormedImage("font.ttf", sfnt(["cvt ", "bhed"]))).toBe("sfnt");
    expect(wellFormedImage("font.woff", woff(["cvt ", "head"]))).toBe("woff");
    expect(wellFormedImage("font.woff", woff(["cvt ", "head:c"]))).toBe("woff");
  });
  it("admits fonts without cvt unchanged", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head:12", "STAT"]))).toBe("sfnt");
    expect(wellFormedImage("font.woff", woff(["STAT"]))).toBe("woff");
  });
  it("rejects cvt with no full head table", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head:53", "cvt "]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt(["cvt ", "STAT", "head:12"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["cvt "]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["cvt ", "STAT"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["cvt ", "head:53"]))).toBeNull();
  });
});
