// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'head' describes the font's glyph set, but 'OS/2' carries the metrics
// and classification (weight/width class, subscript/superscript metrics,
// first/last char index) for those glyphs and is a required table.
// Even the shortest OS/2 form (version 0) is 68 bytes, so a shorter
// OS/2 cannot hold the fields it must declare.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "OS/2" is a 68-byte version-0 table; "OS/2:67" is truncated one byte
// short of that minimum; "OS/2:c" stores 4 compressed bytes for a
// 68-byte original (WOFF only).
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "OS/2" ? new Array<number>(68).fill(0) : tag === "OS/2:67" ? new Array<number>(67).fill(0) : tag.startsWith("OS/2:") ? [0, 0, 0, 0] : [0, 0, 0, 0];
const name = (tag: string): string => (tag.startsWith("OS/2:") ? "OS/2" : tag);
const origLength = (tag: string): number => (tag === "OS/2:c" ? 68 : body(tag).length);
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

describe('scanner sfnt head without OS/2 (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a font whose head glyphs carry an OS/2 table", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2"]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt(["OS/2", "head", "STAT"]))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff(["head", "OS/2"]))).toBe("woff");
    expect(wellFormedImage("a.woff", woff(["head", "OS/2:c"]))).toBe("woff");
    expect(wellFormedImage("a.ttf", sfnt(["bhed", "glyf"]))).toBe("sfnt");
  });
  it("rejects a font carrying head with no OS/2 metrics for its glyphs", () => {
    expect(wellFormedImage("a.ttf", sfnt(["head"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "STAT"]))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(["head", "OS/2:67"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head"]))).toBeNull();
    expect(wellFormedImage("a.woff", woff(["head", "OS/2:67"]))).toBeNull();
  });
});
