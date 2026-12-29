// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'vhea' vertical metrics (ascent, descent, advanceHeightMax, ...) are in
// font units whose scale (unitsPerEm) lives in 'head' (or its bitmap
// variant 'bhed', same layout): a fixed 54-byte table (OpenType spec,
// 'vhea' and 'head' tables). Without a full 54-byte head/bhed beside vhea
// the vertical metrics have no scale.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "head"/"bhed" hold the full 54-byte header; "head:53"/"head:12" are the
// same tag truncated below the fixed size. "vhea" is the fixed 36-byte
// vertical header (version 1.1, ascent 880, descent -120).
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed"
    ? header()
    : tag === "head:53"
      ? header().slice(0, 53)
      : tag === "head:12" || tag === "bhed:12"
        ? header().slice(0, 12)
        : tag === "vhea"
          ? [0, 1, 0x10, 0, 0x03, 0x70, 0xff, 0x88, ...new Array<number>(28).fill(0)]
          : [0, 0, 0, 0];
const name = (tag: string): string => (tag.startsWith("head:") ? "head" : tag.startsWith("bhed:") ? "bhed" : tag);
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


describe('scanner sfnt vhea without head (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose vhea metrics are paired with a full head table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "vhea"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["vhea", "STAT", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "vhea"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "vhea"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["head", "STAT"]))).toBe("sfnt");
  });
  it("rejects a font carrying vhea metrics with no full head table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head:53", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["vhea", "STAT", "head:12"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["vhea"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head:53", "vhea"]))).toBeNull();
    // head and bhed are distinct tags and can coexist; selection must
    // match wellFormedSfnt findLast, so a truncated bhed after a full
    // head is the head table and cannot be bypassed.
    expect(wellFormedImage("a.ttf", sfnt(["head", "bhed:12", "vhea"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["bhed:12", "head", "vhea"]))).toBe("sfnt");
  });
});
