// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (OpenType specification, Offset Table): searchRange is
// 16 * 2^entrySelector, entrySelector is floor(log2(numTables)), and
// rangeShift is 16 * numTables - searchRange. An sfnt whose offset-table
// search fields disagree with its table count is not a well-formed font;
// fields that follow the formula remain well-formed.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >>> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
// One head table (12 bytes) after a 28-byte offset table + directory.
const sfnt = (searchRange: number, entrySelector: number, rangeShift: number): Uint8Array =>
  new Uint8Array([
    ...u32(0x00010000),
    ...u16(1),
    ...u16(searchRange),
    ...u16(entrySelector),
    ...u16(rangeShift),
    ...ascii("head"),
    ...u32(0),
    ...u32(28),
    ...u32(12),
    ...new Array<number>(12).fill(0),
  ]);

describe("scanner sfnt offset-table search fields follow numTables (OpenType spec: searchRange/entrySelector/rangeShift) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an sfnt whose search fields match its table count", () => {
    // numTables 1: entrySelector 0, searchRange 16, rangeShift 0.
    expect(wellFormedImage("a.ttf", sfnt(16, 0, 0))).toBe("sfnt");
  });

  it("rejects an sfnt whose search fields disagree with its table count", () => {
    expect(wellFormedImage("a.ttf", sfnt(0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(16, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt(16, 0, 16))).toBeNull();
  });
});
