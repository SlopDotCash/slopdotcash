// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'maxp' counts the glyphs in the font; 'cmap' maps character codes to
// those glyphs and is a required table in every sfnt font, so a font
// carrying maxp with no cmap gives no way to reach any glyph it counts.
// The cmap header (version uint16 + numTables uint16) is 4 bytes, so a
// cmap shorter than that is not a character map at all.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "cmap" is the 4-byte cmap header; "cmap:2" is the same tag truncated
// inside that header; "cmap:c" stores 2 compressed bytes for a 4-byte
// original (WOFF only).
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "cmap" ? [0, 0, 0, 1] : tag.startsWith("cmap:") ? [0, 0] : [0, 0, 0, 0];
const name = (tag: string): string => (tag.startsWith("cmap:") ? "cmap" : tag);
const origLength = (tag: string): number => (tag === "cmap:c" ? 4 : body(tag).length);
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

describe('scanner sfnt maxp without cmap (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose maxp glyphs are reachable through cmap", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp", "cmap"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["cmap", "maxp", "head", "STAT"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["maxp", "cmap"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["maxp", "cmap:c"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "glyf"]))).toBe("sfnt");
  });
  it("rejects a font carrying maxp with no cmap to reach its glyphs", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "maxp", "cmap:2"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["maxp", "cmap:2"]))).toBeNull();
  });
});
