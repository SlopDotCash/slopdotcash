// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const tag = (name: string): number[] => name.split("").map((char) => char.charCodeAt(0));

// Minimal sfnt: a 12-byte head table, plus a just table with the given
// length, version, format, and horizontal/vertical data offsets when given.
const font = (just?: { length: number; version?: number; format?: number; horiz?: number; vert?: number }): Uint8Array => {
  const count = just === undefined ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const justOffset = headOffset + 12;
  const justBytes = just === undefined ? [] : [...u32(just.version ?? 0x00010000), ...u16(just.format ?? 0), ...u16(just.horiz ?? 0), ...u16(just.vert ?? 0)];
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
    ...(just === undefined ? [] : [...tag("just"), ...u32(0), ...u32(justOffset), ...u32(just.length)]),
    ...new Array<number>(12).fill(0),
    ...justBytes.slice(0, just?.length ?? 0),
    ...new Array<number>(Math.max(0, (just?.length ?? 0) - justBytes.length)).fill(0),
  ];
  return new Uint8Array(bytes);
};

describe('scanner sfnt just table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its just table is version 1.0 format 0 with in-table data offsets", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 10 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 12, horiz: 10 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 14, horiz: 10, vert: 12 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 10, version: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 10, version: 0x00020000 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 10, format: 1 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 9 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 12, horiz: 4 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 12, vert: 12 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 12, horiz: 99 }))).toBeNull();
  });
});
