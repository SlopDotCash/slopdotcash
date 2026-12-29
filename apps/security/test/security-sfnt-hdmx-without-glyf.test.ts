// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The 'hdmx' horizontal device metrics table caches advance widths at
// specific pixel sizes for glyphs whose widths are changed by TrueType
// instructions acting on phantom points. Phantom points and TrueType
// instructions only exist with TrueType outlines, so a font carrying
// 'hdmx' with no 'glyf' table caches device widths for glyphs that
// cannot exist.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
const body = (tag: string): number[] => (tag === "head" || tag === "bhed" ? header() : [0, 0, 0, 0]);
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const align4 = (value: number): number => Math.ceil(value / 4) * 4;

const sfnt = (tags: ReadonlyArray<string>): Uint8Array => {
  const directoryEnd = 12 + 16 * tags.length;
  let offset = directoryEnd;
  const entries: number[] = [];
  const data: number[] = [];
  for (const tag of tags) {
    const table = body(tag);
    entries.push(...ascii(tag), ...u32(0), ...u32(offset), ...u32(table.length));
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
    entries.push(...ascii(tag), ...u32(offset), ...u32(table.length), ...u32(table.length), ...u32(0));
    data.push(...table, ...new Array<number>(align4(table.length) - table.length).fill(0));
    offset += align4(table.length);
  }
  const head = [...ascii("wOFF"), ...u32(0x00010000), ...u32(offset), ...u16(tags.length), ...u16(0)];
  return new Uint8Array([...head, ...new Array<number>(44 - head.length).fill(0), ...entries, ...data]);
};

describe('scanner sfnt hdmx without glyf (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose hdmx widths serve TrueType glyph instructions", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "hdmx", "glyf"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["head", "glyf", "name", "hdmx"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "hdmx", "glyf"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["head", "name"]))).toBe("sfnt");
  });
  it("rejects a font carrying hdmx with no glyf table for its device widths", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "hdmx"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "name", "hdmx"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "CFF ", "hdmx"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "hdmx"]))).toBeNull();
  });
});
