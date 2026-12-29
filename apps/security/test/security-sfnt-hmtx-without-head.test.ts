// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'hmtx' advance widths and left side bearings are in font units whose
// scale (unitsPerEm) lives in 'head' (or its bitmap variant 'bhed', same
// layout): a fixed 54-byte table. Without a full 54-byte head/bhed beside
// hmtx the horizontal metrics have no scale.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "head"/"bhed" hold the full 54-byte header; "head:53"/"head:12" are the
// same tag truncated below the fixed size. "hmtx" holds one longHorMetric
// record (advanceWidth, lsb).
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed"
    ? header()
    : tag === "head:53"
      ? header().slice(0, 53)
      : tag === "head:12" || tag === "bhed:12"
        ? header().slice(0, 12)
        : tag === "hmtx"
          ? [0x02, 0x58, 0, 0]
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


describe('scanner sfnt hmtx without head (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose hmtx metrics are paired with a full head table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "hmtx"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["hmtx", "STAT", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "hmtx"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "hmtx"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["head", "STAT"]))).toBe("sfnt");
  });
  it("rejects a font carrying hmtx metrics with no full head table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head:53", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["hmtx", "STAT", "head:12"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["hmtx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head:53", "hmtx"]))).toBeNull();
    // head and bhed are distinct tags, so duplicate-tag refusal does not
    // fire; tablesEnd must judge the same (last) head/bhed as wellFormedSfnt.
    expect(wellFormedImage("a.ttf", sfnt(["head", "bhed:12", "hmtx"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["bhed:12", "head", "hmtx"]))).toBe("sfnt");
  });
});
