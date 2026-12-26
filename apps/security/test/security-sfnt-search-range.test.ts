// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [value >> 8, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];

// One "head" table of 12 bytes at offset 28. For numTables=1 the OpenType
// offset table requires searchRange=16, entrySelector=0, rangeShift=0.
const font = (searchRange: number, entrySelector: number, rangeShift: number): Uint8Array =>
  new Uint8Array([
    ...u32(0x00010000), ...u16(1), ...u16(searchRange), ...u16(entrySelector), ...u16(rangeShift),
    ...new TextEncoder().encode("head"), ...u32(0), ...u32(28), ...u32(12),
    ...Array.from({ length: 12 }, () => 0),
  ]);

// Three tables; numTables=3 requires searchRange=32, entrySelector=1, rangeShift=16.
const font3 = (searchRange: number, entrySelector: number, rangeShift: number): Uint8Array =>
  new Uint8Array([
    ...u32(0x00010000), ...u16(3), ...u16(searchRange), ...u16(entrySelector), ...u16(rangeShift),
    ...["head", "maxp", "name"].flatMap((tag, index) => [...new TextEncoder().encode(tag), ...u32(0), ...u32(60 + 12 * index), ...u32(12)]),
    ...Array.from({ length: 36 }, () => 0),
  ]);

describe('scanner sfnt search range (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its binary-search triplet matches numTables", () => {
    expect(wellFormedImage("a.ttf", font(16, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font3(32, 1, 16))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", font3(16, 0, 32))).toBeNull();
  });
});
