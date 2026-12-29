// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'VDMX' records per-glyph vertical device metrics (the y extents of each
// glyph at a given ppem) for vertical layout, whose advance heights and
// top side bearings live in 'vmtx', an array of 4-byte longVerMetric
// records. Without a 'vmtx' table holding at least one such record the
// glyphs 'VDMX' measures have no vertical metrics at all.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "vmtx" holds one 4-byte longVerMetric; "vmtx:3" is truncated one byte
// short of a single metric record; "vmtx:c" is a WOFF table compressed to
// 2 bytes whose origLength is still the full 4-byte record.
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "vmtx:3" ? [0, 0, 0] : tag === "vmtx:c" ? [0, 0] : [0, 0, 0, 0, 0, 0, 0, 0];
const name = (tag: string): string => (tag.startsWith("vmtx:") ? "vmtx" : tag);
const orig = (tag: string): number => (tag === "vmtx:c" ? 4 : body(tag).length);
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
    entries.push(...ascii(name(tag)), ...u32(offset), ...u32(table.length), ...u32(orig(tag)), ...u32(0));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(tags.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entries, ...data]);
};

describe('scanner sfnt VDMX without vmtx (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose VDMX is paired with its vmtx metrics", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "VDMX", "vmtx"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["vmtx", "VDMX", "head"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["VDMX", "vmtx"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["VDMX", "vmtx:c"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "glyf"]))).toBe("sfnt");
  });
  it("rejects a font carrying VDMX with no vmtx vertical metrics", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "VDMX", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "VDMX", "vmtx:3"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "vmtx:3"]))).toBeNull();
  });
});
