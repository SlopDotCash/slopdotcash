// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const tag = (name: string): number[] => name.split("").map((char) => char.charCodeAt(0));

// Minimal sfnt: a 12-byte head table, plus a Zapf table with the given
// length, version, reserved word, extraInfo offset, and lookup format.
const font = (zapf?: { length: number; version?: number; reserved?: number; extraInfo?: number; lookup?: number }): Uint8Array => {
  const count = zapf === undefined ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const zapfOffset = headOffset + 12;
  const zapfBytes =
    zapf === undefined ? [] : [...u16(zapf.version ?? 2), ...u16(zapf.reserved ?? 0), ...u32(zapf.extraInfo ?? 0), ...u16(zapf.lookup ?? 0), ...u32(0)];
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
    ...(zapf === undefined ? [] : [...tag("Zapf"), ...u32(0), ...u32(zapfOffset), ...u32(zapf.length)]),
    ...new Array<number>(12).fill(0),
    ...zapfBytes.slice(0, zapf?.length ?? 0),
    ...new Array<number>(Math.max(0, (zapf?.length ?? 0) - zapfBytes.length)).fill(0),
  ];
  return new Uint8Array(bytes);
};

describe('scanner sfnt Zapf table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its Zapf table is a version 1 or 2 header with a real glyph-info body", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 10 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 12, version: 1 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 12, lookup: 2, extraInfo: 10 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 10, version: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 10, version: 3 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 10, reserved: 1 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 7 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 8 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 8, version: 1 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 10, lookup: 3 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 10, extraInfo: 4 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 10, extraInfo: 99 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 12, extraInfo: 12 }))).toBeNull();
  });
});
