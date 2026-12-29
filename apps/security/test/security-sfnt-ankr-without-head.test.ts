// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 'ankr' anchor point coordinates are in font design units (FUnits), so scaling
// them needs unitsPerEm, the uint16 at byte offset 18 of 'head'/'bhed';
// a font with an 'ankr' table but no 'head', or a 'head' shorter than 20 bytes that
// cannot contain unitsPerEm, has anchor points in an unknown unit scale.
const header = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, 0, 1, 0, 0); // version 1.0
  bytes.splice(12, 4, 0x5f, 0x0f, 0x3c, 0xf5); // magicNumber
  bytes.splice(18, 2, 0x03, 0xe8); // unitsPerEm 1000
  return bytes;
};
// "head"/"bhed" is the full 54-byte header; "head:19" is truncated just
// before unitsPerEm ends; "head:c" stores 12 compressed bytes for a
// 20-byte original (WOFF only); "ankr" is a version 0 header.
const body = (tag: string): number[] =>
  tag === "head" || tag === "bhed" ? header() : tag === "head:19" ? header().slice(0, 19) : tag === "head:c" ? header().slice(0, 12) : tag === "ankr" ? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] : [0, 1, 0, 1, 0, 0, 0, 0];
const name = (tag: string): string => tag.split(":")[0] ?? tag;
const origLength = (tag: string): number => (tag === "head:c" ? 20 : body(tag).length);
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

describe("sfnt ankr without head", () => {
  it("admits ankr with a full head, in either order", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "ankr"]))).toBe("sfnt");
    expect(wellFormedImage("font.ttf", sfnt(["ankr", "bhed"]))).toBe("sfnt");
    expect(wellFormedImage("font.woff", woff(["ankr", "head"]))).toBe("woff");
    expect(wellFormedImage("font.woff", woff(["ankr", "head:c"]))).toBe("woff");
  });
  it("admits fonts without ankr unchanged", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head", "STAT"]))).toBe("sfnt");
    expect(wellFormedImage("font.woff", woff(["STAT"]))).toBe("woff");
  });
  it("rejects ankr with no head that can hold unitsPerEm", () => {
    expect(wellFormedImage("font.ttf", sfnt(["head:19", "ankr"]))).toBeNull();
    expect(wellFormedImage("font.ttf", sfnt(["ankr", "STAT", "head:19"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["ankr"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["ankr", "STAT"]))).toBeNull();
    expect(wellFormedImage("font.woff", woff(["ankr", "head:19"]))).toBeNull();
  });
});
