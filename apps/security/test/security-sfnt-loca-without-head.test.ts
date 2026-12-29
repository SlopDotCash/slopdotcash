// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'loca' holds glyph offsets whose entry format (short or long) is given
// by 'head' indexToLocFormat, an int16 at byte offset 50 of 'head'; a
// 'loca' font with no 'head', or a 'head' shorter than 52 bytes that
// cannot contain that field, has offsets in an unknown format. 'bhed'
// is the bitmap-font header and carries no indexToLocFormat for 'loca'.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "head" is the full 54-byte header; "head:51" is truncated just before
// indexToLocFormat ends; "head:c" stores 8 compressed bytes for a
// 54-byte original (WOFF only); "loca" is one glyph offset.
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "head:51" ? header().slice(0, 51) : tag === "head:c" ? [0, 1, 0, 0, 0, 0, 0, 0] : [0, 0, 0, 0];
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
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(tags.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entries, ...data]);
};

describe('scanner sfnt loca without head (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose loca offsets have a head indexToLocFormat", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "loca"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["loca", "head", "STAT"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["loca", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["loca", "head:c"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "STAT"]))).toBe("sfnt");
  });
  it("rejects a font carrying loca with no head to give its offset format", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head:51", "loca"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "loca"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["loca"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["loca", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["loca", "head:51"]))).toBeNull();
  });
});
