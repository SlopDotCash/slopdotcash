// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'glyf' outlines carry no advance widths: horizontal metrics live in
// 'hmtx', an array of longHorMetric records (advanceWidth u16 + lsb i16,
// 4 bytes each) whose count comes from hhea.numberOfHMetrics. Without an
// hmtx holding at least one full record beside glyf, no glyph can be laid
// out. For WOFF the uncompressed origLength is what must reach 4 bytes.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "head" holds the full 54-byte header. "hmtx" holds one longHorMetric
// (advanceWidth 1000, lsb 0); "hmtx:3" is the same tag truncated below one
// record. "glyf" holds one empty glyph header (numberOfContours, xMin,
// yMin, xMax, yMax).
const body = (tag: string): number[] =>
  tag === "head"
    ? header()
    : tag === "hmtx"
      ? [0x03, 0xe8, 0, 0]
      : tag === "hmtx:3"
        ? [0x03, 0xe8, 0]
        : tag === "glyf"
          ? [0, 1, 0, 0, 0, 0, 0x03, 0xe8, 0x03, 0xe8]
          : [0, 0, 0, 0];
const name = (tag: string): string => (tag.startsWith("hmtx:") ? "hmtx" : tag);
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


describe('scanner sfnt glyf without hmtx (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose glyf outlines are paired with an hmtx table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "glyf", "hmtx"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["hmtx", "STAT", "glyf", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["glyf", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["head", "STAT"]))).toBe("sfnt");
  });
  it("rejects a font carrying glyf outlines with no usable hmtx table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "glyf"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["glyf", "STAT", "head"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "glyf", "hmtx:3"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["glyf", "hmtx:3"]))).toBeNull();
  });
});
