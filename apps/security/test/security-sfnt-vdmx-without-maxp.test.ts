// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'VDMX' holds one vertical device-metrics record per glyph, so its
// records are counted against numGlyphs, the uint16 at byte offset 4 of
// 'maxp'; a 'VDMX' font with no 'maxp', or a 'maxp' shorter than 6 bytes
// that cannot contain numGlyphs, has records for an unknown glyph set.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "maxp" is the 6-byte version 0.5 table ending in numGlyphs; "maxp:5"
// is truncated just before numGlyphs ends; "maxp:c" stores 4 compressed
// bytes for a 6-byte original (WOFF only); "VDMX" is one ratio group.
const body = (tag: string): number[] =>
  tag === "head" ? header() : tag === "maxp" ? [0, 5, 0, 0, 0, 2] : tag === "maxp:5" ? [0, 5, 0, 0, 0] : tag === "maxp:c" ? [0, 5, 0, 0] : [0, 1, 0, 1, 0, 0, 0, 0];
const name = (tag: string): string => tag.split(":")[0] ?? tag;
const origLength = (tag: string): number => (tag === "maxp:c" ? 6 : body(tag).length);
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

describe("sfnt VDMX without maxp", () => {
  it("admits VDMX with a full maxp, in either order", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "VDMX", "maxp"]))).toBe("sfnt");
    expect(wellFormedImage("font.ttf", sfnt(["maxp", "VDMX", "head"]))).toBe("sfnt");
    expect(wellFormedImage("font.woff", woff(["VDMX", "maxp"]))).toBe("woff");
    expect(wellFormedImage("font.woff", woff(["VDMX", "maxp:c"]))).toBe("woff");
  });
  it("admits fonts without VDMX unchanged", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "STAT"]))).toBe("sfnt");
    expect(wellFormedImage("font.woff", woff(["head"]))).toBe("woff");
  });
  it("rejects VDMX with no maxp that can hold numGlyphs", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "VDMX"]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt(["VDMX", "STAT", "head"]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt(["head", "VDMX", "maxp:5"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["VDMX"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["VDMX", "STAT"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["VDMX", "maxp:5"]))).toBeNull();
  });
});
