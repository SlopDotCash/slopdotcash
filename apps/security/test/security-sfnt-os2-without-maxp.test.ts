// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'OS/2' declares metrics for the font's character/glyph set (average
// char width, first/last char index, cap/x height, typo metrics), whose
// size is numGlyphs, the uint16 'maxp' declares at offset 4. Without a
// 'maxp' table of at least 6 bytes that glyph set has no declared size.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
const os2 = (): number[] => {
  const bytes = new Array<number>(96).fill(0); // OS/2 version 4 length
  bytes.splice(0, 2, 0, 4); // version 4
  bytes.splice(2, 2, 0, 100); // xAvgCharWidth
  bytes.splice(64, 2, 0, 32); // usFirstCharIndex
  bytes.splice(66, 2, 0, 126); // usLastCharIndex
  return bytes;
};
// "maxp" is a 6-byte v0.5 table (numGlyphs uint16 at offset 4);
// "maxp:4" is the same tag truncated before numGlyphs.
const body = (tag: string): number[] =>
  tag === "head" ? header() : tag === "OS/2" ? os2() : tag === "maxp" ? [0, 0, 0x50, 0, 0, 1] : tag === "maxp:4" ? [0, 0, 0x50, 0] : [0, 0, 0, 0];
const name = (tag: string): string => (tag === "maxp:4" ? "maxp" : tag);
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
    entries.push(...ascii(name(tag)), ...u32(offset), ...u32(table.length), ...u32(table.length), ...u32(0));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(tags.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entries, ...data]);
};

describe('scanner sfnt OS/2 without maxp (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose OS/2 glyph set is bounded by maxp", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2", "maxp"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["maxp", "OS/2", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "OS/2", "maxp"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp"]))).toBe("sfnt");
  });
  it("rejects a font carrying OS/2 with no maxp table defining its glyph count", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["OS/2", "head", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2", "maxp:4"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "OS/2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "OS/2", "maxp:4"]))).toBeNull();
  });
});
