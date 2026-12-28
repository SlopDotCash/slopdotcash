// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const tag = (name: string): number[] => name.split("").map((char) => char.charCodeAt(0));

// Minimal sfnt: a 12-byte head table, plus a Sill table with the given
// length, version, language count, and [numSettings, offset] entries
// (the default entry first, then one entry per language).
const font = (sill?: { length: number; version?: number; numLangs?: number; entries?: Array<[number, number]> }): Uint8Array => {
  const count = sill === undefined ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const sillOffset = headOffset + 12;
  const entries = sill?.entries ?? [
    [0, 28],
    [1, 28],
  ];
  const sillBytes =
    sill === undefined
      ? []
      : [
          ...u32(sill.version ?? 0x00010000),
          ...u16(sill.numLangs ?? 1),
          ...u16(1),
          ...u16(0),
          ...u16(0),
          ...entries.flatMap(([numSettings, offset]) => [...tag("enUS"), ...u16(numSettings), ...u16(offset)]),
          ...u32(0x66656131),
          ...u16(1),
          ...u16(0),
        ];
  const bytes = [
    ...u32(0x00010000),
    ...u16(count),
    ...u16(0),
    ...u16(0),
    ...u16(0),
    ...tag("head"),
    ...u32(0),
    ...u32(headOffset),
    ...u32(12),
    ...(sill === undefined ? [] : [...tag("Sill"), ...u32(0), ...u32(sillOffset), ...u32(sill.length)]),
    ...new Array<number>(12).fill(0),
    ...sillBytes.slice(0, sill?.length ?? 0),
    ...new Array<number>(Math.max(0, (sill?.length ?? 0) - sillBytes.length)).fill(0),
  ];
  return new Uint8Array(bytes);
};

describe('scanner sfnt Sill table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its Sill table is a version 1 header whose language entries fit", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 20, numLangs: 0, entries: [[0, 20]] }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 36 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 36, version: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 36, version: 0x00020000 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 19, numLangs: 0, entries: [[0, 20]] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 12 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 28, numLangs: 2 }))).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        font({
          length: 36,
          entries: [
            [0, 28],
            [1, 20],
          ],
        }),
      ),
    ).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        font({
          length: 36,
          entries: [
            [0, 28],
            [1, 99],
          ],
        }),
      ),
    ).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        font({
          length: 36,
          entries: [
            [0, 28],
            [2, 28],
          ],
        }),
      ),
    ).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        font({
          length: 36,
          entries: [
            [1, 0],
            [1, 28],
          ],
        }),
      ),
    ).toBeNull();
  });
});
