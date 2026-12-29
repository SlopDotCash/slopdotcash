// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'OS/2' records usFirstCharIndex/usLastCharIndex, the minimum and maximum
// Unicode code points in the font's 'cmap' character-to-glyph mapping;
// without cmap there is no mapping for those indices to bound. A cmap
// header (version + numTables) plus one EncodingRecord is 12 bytes, so a
// cmap shorter than that holds no encoding record at all.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "cmap" is a 12-byte header plus one EncodingRecord; "cmap:8" is the
// same tag truncated inside that record; "cmap:c" stores 8 compressed
// bytes for a 12-byte original (WOFF only).
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "cmap" ? [0, 0, 0, 1, 0, 3, 0, 1, 0, 0, 0, 12] : tag.startsWith("cmap:") ? [0, 0, 0, 1, 0, 3, 0, 1] : tag === "OS/2" ? [0, 4, 0, 0] : [0, 0, 0, 0];
const name = (tag: string): string => (tag.startsWith("cmap:") ? "cmap" : tag);
const origLength = (tag: string): number => (tag === "cmap:c" ? 12 : body(tag).length);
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

describe('scanner sfnt OS/2 without cmap (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose OS/2 character indices bound a cmap mapping", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2", "cmap"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["cmap", "OS/2", "head", "STAT"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["OS/2", "cmap"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["OS/2", "cmap:c"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "glyf"]))).toBe("sfnt");
  });
  it("rejects a font carrying OS/2 with no cmap mapping to bound", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2", "cmap:8"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["OS/2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["OS/2", "cmap:8"]))).toBeNull();
  });
});
