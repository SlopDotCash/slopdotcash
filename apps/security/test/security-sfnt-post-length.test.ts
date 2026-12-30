// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType post table): every PostScript table begins
// with a fixed 32-byte header: Version16Dot16 version, italicAngle,
// underlinePosition, underlineThickness, isFixedPitch, and the four
// min/max memory fields for Type 42 and Type 1 fonts. A post table
// shorter than 32 bytes cannot carry that fixed header, and a font
// carrying such a truncated post is not a well-formed sfnt font.
// Duplicate table tags are rejected by the directory walk before
// this guard is reached.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const u16 = (value: number): number[] => [(value >>> 8) & 0xff, value & 0xff];
const align4 = (value: number): number => Math.ceil(value / 4) * 4;

// Minimal sfnt font: offset table, one directory record per table,
// then each table body at a 4-byte aligned offset.
const sfnt = (tables: ReadonlyArray<readonly [string, number]>): Uint8Array => {
  const directoryEnd = 12 + 16 * tables.length;
  let offset = directoryEnd;
  const records: number[] = [];
  const bodies: number[] = [];
  for (const [tag, length] of tables) {
    records.push(...ascii(tag), ...u32(0), ...u32(offset), ...u32(length));
    bodies.push(...new Array<number>(align4(length)).fill(0));
    offset += align4(length);
  }
  return new Uint8Array([...u32(0x00010000), ...u16(tables.length), ...u16(0), ...u16(0), ...u16(0), ...records, ...bodies]);
};

describe("scanner sfnt post table length (OpenType post fixed header) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a font whose post table is 32 bytes", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 54], ["post", 32]]))).toBe("sfnt");
  });
  it("admits a font whose post table is longer than 32 bytes", () => {
    expect(wellFormedImage("a.ttf", sfnt([["post", 64], ["head", 54]]))).toBe("sfnt");
  });
  it("admits a font with no post table, unchanged", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 54]]))).toBe("sfnt");
  });
  it("rejects a font whose post table is 31 bytes", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 54], ["post", 31]]))).toBeNull();
  });
  it("rejects a font whose post table is 16 bytes, in either order", () => {
    expect(wellFormedImage("a.ttf", sfnt([["post", 16], ["head", 54]]))).toBeNull();
  });
  it("rejects a font whose post table is empty", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 54], ["post", 0]]))).toBeNull();
  });
  it("rejects duplicate post tables before the length guard", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 54], ["post", 32], ["post", 32]]))).toBeNull();
  });
});
