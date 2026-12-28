// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const tag = (name: string): number[] => name.split("").map((char) => char.charCodeAt(0));

// Minimal sfnt: a 12-byte head table, plus a prop table with the given
// length, version, format, default properties, and lookup format when given.
const font = (prop?: { length: number; version?: number; format?: number; defaults?: number; lookup?: number }): Uint8Array => {
  const count = prop === undefined ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const propOffset = headOffset + 12;
  const propBytes =
    prop === undefined ? [] : [...u32(prop.version ?? 0x00010000), ...u16(prop.format ?? 0), ...u16(prop.defaults ?? 0), ...u16(prop.lookup ?? 0)];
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
    ...(prop === undefined ? [] : [...tag("prop"), ...u32(0), ...u32(propOffset), ...u32(prop.length)]),
    ...new Array<number>(12).fill(0),
    ...propBytes.slice(0, prop?.length ?? 0),
    ...new Array<number>(Math.max(0, (prop?.length ?? 0) - propBytes.length)).fill(0),
  ];
  return new Uint8Array(bytes);
};

describe('scanner sfnt prop table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its prop table is a version 1.0-3.0 header whose format matches its lookup data", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 8 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 8, version: 0x00020000 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 10, version: 0x00030000, format: 1, lookup: 2 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 8, version: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 8, version: 0x00040000 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 8, format: 2 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 7 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 10 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 8, format: 1 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 10, format: 1, lookup: 3 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 8, defaults: 0x0060 }))).toBeNull();
  });
});
