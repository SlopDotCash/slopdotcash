// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'maxp' counts the font's glyphs and bounds its outline storage, but the
// units those glyphs are measured in ('unitsPerEm'), the font bounding
// box, and 'glyphDataFormat' live in 'head' (bitmap variant 'bhed', same
// layout). head/bhed is a fixed 54-byte table; a shorter one is truncated
// before those fields, and a font with maxp but no head/bhed at all has
// no header for its glyph count to belong to.
const header = (length: number): number[] => {
  const bytes = new Array<number>(length).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  if (length >= 16) bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  if (length >= 20) bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "head"/"bhed" is the full 54-byte header; "head:53"/"head:12" are the
// same tag truncated; "head:c" stores 32 compressed bytes for a 54-byte
// original (WOFF only).
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header(54)
  : tag === "head:53" ? header(53)
  : tag === "head:12" ? header(12)
  : tag === "head:c" ? header(32)
  : tag === "maxp" ? [0, 1, 0, 0, 0, 1]
  : [0, 0, 0, 0];
const name = (tag: string): string => (tag.startsWith("head:") ? "head" : tag);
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

describe('scanner sfnt maxp without head (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose maxp glyph count belongs to a full head/bhed header", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["maxp", "STAT", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "maxp"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["maxp", "head"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "head:c"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["head:12"]))).toBe("sfnt");
  });
  it("rejects a font carrying maxp with no full head/bhed header", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head:53", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head:12", "maxp", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "head:53"]))).toBeNull();
  });
});
