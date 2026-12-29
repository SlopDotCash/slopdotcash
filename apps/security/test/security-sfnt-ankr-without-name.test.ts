// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'name' is a required table in every sfnt font (TrueType and CFF alike), and
// its shortest form is the 6-byte header (format, count, stringOffset) before
// the name records and string storage; a font carrying 'ankr' anchor points
// but no 'name' — or a 'name' shorter than that header — has no naming table.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "head" is the full 54-byte header; "name" is the 6-byte header alone
// (format 0, count 1, stringOffset 6); "name:5" is truncated just before the
// header ends; "name:c" stores 4 compressed bytes for a 6-byte original
// (WOFF only); "ankr" is a version 0 header.
const body = (tag: string): number[] =>
  tag === "head"
    ? header()
    : tag === "name"
      ? [0, 0, 0, 1, 0, 6]
      : tag === "name:5"
        ? [0, 0, 0, 1, 0]
        : tag === "name:c"
          ? [0, 0, 0, 1]
          : tag === "ankr"
            ? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
            : [0, 1, 0, 1, 0, 0, 0, 0];
const name = (tag: string): string => tag.split(":")[0] ?? tag;
const origLength = (tag: string): number => (tag === "name:c" ? 6 : body(tag).length);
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

describe("sfnt ankr without name", () => {
  it("admits ankr with a full name, in either order", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "ankr", "name"]))).toBe("sfnt");
    expect(wellFormedImage("font.ttf", sfnt(["name", "ankr", "head"]))).toBe("sfnt");
    expect(wellFormedImage("font.woff", woff(["ankr", "name"]))).toBe("woff");
    expect(wellFormedImage("font.woff", woff(["ankr", "name:c"]))).toBe("woff");
  });
  it("admits fonts without ankr unchanged", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "STAT"]))).toBe("sfnt");
    expect(wellFormedImage("font.woff", woff(["STAT"]))).toBe("woff");
  });
  it("rejects ankr with no name that can hold its header", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "ankr"]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt(["ankr", "STAT", "head"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["ankr"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["ankr", "STAT"]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt(["head", "ankr", "name:5"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["ankr", "name:5"]))).toBeNull();
  });
});
