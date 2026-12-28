// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const tag = (name: string): number[] => name.split("").map((char) => char.charCodeAt(0));

// Minimal sfnt: a 12-byte head table, plus a cvt table of the given length when given.
const font = (cvtLength?: number): Uint8Array => {
  const count = cvtLength === undefined ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const cvtOffset = headOffset + 12;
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
    ...(cvtLength === undefined ? [] : [...tag("cvt "), ...u32(0), ...u32(cvtOffset), ...u32(cvtLength)]),
    ...new Array<number>(12).fill(0),
    ...new Array<number>(cvtLength ?? 0).fill(0),
  ];
  return new Uint8Array(bytes);
};

describe('scanner sfnt cvt table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its cvt table holds whole 16-bit values", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(5))).toBeNull();
  });
});
