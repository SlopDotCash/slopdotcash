// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const tag = (name: string): number[] => name.split("").map((char) => char.charCodeAt(0));

// Minimal sfnt: a 12-byte head table, plus a kerx table with the given
// version/padding/length when given.
const font = (kerx?: { version: number; padding?: number; length?: number }): Uint8Array => {
  const count = kerx === undefined ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const kerxOffset = headOffset + 12;
  const kerxLength = kerx?.length ?? 8;
  const kerxBody = kerx === undefined ? [] : [...u16(kerx.version), ...u16(kerx.padding ?? 0), ...u32(0)].slice(0, kerxLength);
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
    ...(kerx === undefined ? [] : [...tag("kerx"), ...u32(0), ...u32(kerxOffset), ...u32(kerxLength)]),
    ...new Array<number>(12).fill(0),
    ...kerxBody,
    ...(kerx === undefined ? [] : new Array<number>(Math.max(0, kerxLength - kerxBody.length)).fill(0)),
  ];
  return new Uint8Array(bytes);
};

describe('scanner sfnt kerx table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its kerx table is a version 2 or 4 table with zero padding", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ version: 2 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ version: 4 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ version: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ version: 1 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ version: 3 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ version: 2, padding: 1 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ version: 2, length: 4 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ version: 2, length: 0 }))).toBeNull();
  });
});
