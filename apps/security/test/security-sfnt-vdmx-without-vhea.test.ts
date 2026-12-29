// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'VDMX' holds vertical device metrics: per-ratio, per-ppem yMax/yMin
// extents refining the font's vertical layout. That layout is declared
// by 'vhea', the vertical header (ascender/descender/lineGap,
// advanceHeightMax, numberOfLongVerMetrics); without vhea there is no
// vertical header for those device metrics to refine. vhea is a fixed
// 36-byte table, so a shorter one cannot hold its fields at all.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "vhea" is the full 36-byte vertical header; "vhea:32" is the same tag
// truncated before numberOfLongVerMetrics; "vhea:c" stores 32
// compressed bytes for a 36-byte original (WOFF only).
const vhea = (length: number): number[] => {
  const bytes = new Array<number>(length).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  return bytes;
};
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "vhea" ? vhea(36) : tag.startsWith("vhea:") ? vhea(32) : tag === "VDMX" ? [0, 1, 0, 1] : [0, 0, 0, 0];
const name = (tag: string): string => (tag.startsWith("vhea:") ? "vhea" : tag);
const origLength = (tag: string): number => (tag === "vhea:c" ? 36 : body(tag).length);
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

describe('scanner sfnt VDMX without vhea (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose VDMX device metrics refine a vhea vertical header", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "VDMX", "vhea"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["vhea", "VDMX", "head", "STAT"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["VDMX", "vhea"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["VDMX", "vhea:c"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "glyf"]))).toBe("sfnt");
  });
  it("rejects a font carrying VDMX with no vhea vertical header to refine", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "VDMX"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "VDMX", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "VDMX", "vhea:32"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["VDMX", "vhea:32"]))).toBeNull();
  });
});
