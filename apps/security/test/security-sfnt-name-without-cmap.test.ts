// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'cmap' and 'name' are both required tables in every sfnt font; the
// shortest 'cmap' header (version + numTables) is 4 bytes, so a font with a
// 'name' table but no 'cmap', or a 'cmap' shorter than 4 bytes that cannot
// hold that header, names a font that maps no characters at all.

const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "head"/"bhed" is the full 54-byte header; "cmap" is a 4-byte header
// (version 0, numTables 0); "cmap:3" is truncated inside that header;
// "cmap:c" stores 2 compressed bytes for a 4-byte original (WOFF only);
// "name" is a format-0 header with no records.
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "cmap" ? [0, 0, 0, 0] : tag === "cmap:3" ? [0, 0, 0] : tag === "cmap:c" ? [0, 0] : tag === "name" ? [0, 0, 0, 0, 0, 6] : [0, 1, 0, 1, 0, 0, 0, 0];
const name = (tag: string): string => tag.split(":")[0] ?? tag;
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
  const total = offset;
  const headerBytes = [...u32(0x774f4646), ...u32(0x00010000), ...u32(total), ...u16(tags.length), ...u16(0), ...u32(total), ...u16(1), ...u16(0), ...new Array<number>(20).fill(0)];
  return new Uint8Array([...headerBytes, ...entries, ...data]);
};

describe("sfnt name without cmap", () => {
  it("admits name with a cmap header, in either order", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "name", "cmap"]))).toBe("sfnt");
    expect(wellFormedImage("font.ttf", sfnt(["cmap", "name", "bhed"]))).toBe("sfnt");
    expect(wellFormedImage("font.woff", woff(["name", "cmap"]))).toBe("woff");
    expect(wellFormedImage("font.woff", woff(["name", "cmap:c"]))).toBe("woff");
  });
  it("admits fonts without name unchanged", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "STAT"]))).toBe("sfnt");
    expect(wellFormedImage("font.woff", woff(["STAT"]))).toBe("woff");
  });
  it("rejects name with no cmap that can hold its header", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "name"]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt(["name", "STAT", "head"]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt(["head", "name", "cmap:3"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["name"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["name", "STAT"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["name", "cmap:3"]))).toBeNull();
  });
});
