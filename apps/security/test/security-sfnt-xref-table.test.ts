// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const tag = (name: string): number[] => name.split("").map((char) => char.charCodeAt(0));

// Minimal sfnt: a 12-byte head table, plus an xref table with the given
// length, version, flags, entry count, and string offset when given.
const font = (xref?: { length: number; version?: number; flags?: number; entries?: number; strings?: number }): Uint8Array => {
  const count = xref === undefined ? 1 : 2;
  const headOffset = 12 + 16 * count;
  const xrefOffset = headOffset + 12;
  const entries = xref?.entries ?? 0;
  const xrefBytes =
    xref === undefined ? [] : [...u32(xref.version ?? 1), ...u32(xref.flags ?? 0), ...u32(entries), ...u32(xref.strings ?? 16 + 16 * entries)];
  return new Uint8Array([
    ...u32(0x00010000),
    ...u16(count),
    ...u16(0),
    ...u16(0),
    ...u16(0),
    ...tag("head"),
    ...u32(0),
    ...u32(headOffset),
    ...u32(12),
    ...(xref === undefined ? [] : [...tag("xref"), ...u32(0), ...u32(xrefOffset), ...u32(xref.length)]),
    ...new Array<number>(12).fill(0),
    ...xrefBytes.slice(0, xref?.length ?? 0),
    ...new Array<number>(Math.max(0, (xref?.length ?? 0) - xrefBytes.length)).fill(0),
  ]);
};

// head + a valid first xref + a second xref with the given version.
const fontWithDuplicateXref = (secondVersion: number): Uint8Array => {
  const headOffset = 12 + 16 * 3;
  const firstXrefOffset = headOffset + 12;
  const secondXrefOffset = firstXrefOffset + 16;
  const xref = (version: number): number[] => [...u32(version), ...u32(0), ...u32(0), ...u32(16)];
  return new Uint8Array([
    ...u32(0x00010000), ...u16(3), ...u16(0), ...u16(0), ...u16(0),
    ...tag("head"), ...u32(0), ...u32(headOffset), ...u32(12),
    ...tag("xref"), ...u32(0), ...u32(firstXrefOffset), ...u32(16),
    ...tag("xref"), ...u32(0), ...u32(secondXrefOffset), ...u32(16),
    ...new Array<number>(12).fill(0),
    ...xref(1),
    ...xref(secondVersion),
  ]);
};

describe('scanner sfnt xref table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its xref table is a version 1 header whose entries and strings fit", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 16 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 36, entries: 1 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 16, version: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 16, version: 2 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 16, flags: 1 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 15 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 16, entries: 1 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 32, entries: 1, strings: 16 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 16, strings: 20 }))).toBeNull();
    expect(wellFormedImage("a.ttf", fontWithDuplicateXref(2))).toBeNull();
    expect(wellFormedImage("a.ttf", fontWithDuplicateXref(1))).toBeNull();
  });
});
