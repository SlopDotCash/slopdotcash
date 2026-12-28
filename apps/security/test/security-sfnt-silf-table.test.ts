// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const tag = (name: string): number[] => name.split("").map((char) => char.charCodeAt(0));

// Minimal sfnt: a 12-byte head table, plus a Silf table holding the given
// bytes, truncated or zero-padded to the given length.
const font = (silf?: { bytes: number[]; length?: number }): Uint8Array => {
  const count = silf === undefined ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const silfOffset = headOffset + 12;
  const silfLength = silf === undefined ? 0 : (silf.length ?? silf.bytes.length);
  const silfBytes = silf === undefined ? [] : [...silf.bytes.slice(0, silfLength), ...new Array<number>(Math.max(0, silfLength - silf.bytes.length)).fill(0)];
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
    ...(silf === undefined ? [] : [...tag("Silf"), ...u32(0), ...u32(silfOffset), ...u32(silfLength)]),
    ...new Array<number>(12).fill(0),
    ...silfBytes,
  ];
  return new Uint8Array(bytes);
};

const v1 = [...u32(0x00010000), ...u16(1), ...u32(10), ...u32(0)];
const v2 = [...u32(0x00020000), ...u16(1), ...u16(0), ...u32(12), ...u32(0)];
const v3 = [...u32(0x00030000), ...u32(0x00020000), ...u16(1), ...u16(0), ...u32(16), ...u32(0)];
const v4 = [...u32(0x00040000), ...u32(0x00030000), ...u16(1), ...u16(0), ...u32(16), ...u32(0)];
const v5 = [...u32(0x00050000), ...u32(0), ...u32(0)];
const v2Two = [...u32(0x00020000), ...u16(2), ...u16(0), ...u32(16), ...u32(20), ...u32(0), ...u32(0)];

// Two Silf entries: a valid v2 first table, then a second Silf holding the
// given bytes. Every Silf entry must be validated, not just the first.
const fontDupSilf = (second: number[]): Uint8Array => {
  const bytes = [
    ...u32(0x00010000),
    ...u16(3),
    ...u16(0),
    ...u16(0),
    ...u16(0),
    ...tag("head"),
    ...u32(0),
    ...u32(60),
    ...u32(12),
    ...tag("Silf"),
    ...u32(0),
    ...u32(72),
    ...u32(v2.length),
    ...tag("Silf"),
    ...u32(0),
    ...u32(72 + v2.length),
    ...u32(second.length),
    ...new Array<number>(12).fill(0),
    ...v2,
    ...second,
  ];
  return new Uint8Array(bytes);
};

describe('scanner sfnt Silf table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its Silf table is a version 1-5 Graphite header whose subtable offsets land in the table", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: v1 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: v2 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: v3 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: v4 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: v5 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: v2Two }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: [...u32(0), ...u16(1), ...u16(0), ...u32(12), ...u32(0)] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: [...u32(0x00060000), ...u32(0), ...u32(0)] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: v2, length: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: v2, length: 8 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: v5, length: 8 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: [...u32(0x00020000), ...u16(0), ...u16(0), ...u32(0)] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: [...u32(0x00020000), ...u16(1), ...u16(1), ...u32(12), ...u32(0)] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: [...u32(0x00020000), ...u16(1), ...u16(0), ...u32(8), ...u32(0)] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: [...u32(0x00020000), ...u16(1), ...u16(0), ...u32(99), ...u32(0)] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: [...u32(0x00020000), ...u16(1), ...u16(0), ...u32(16), ...u32(0)] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: [...u32(0x00020000), ...u16(2), ...u16(0), ...u32(20), ...u32(16), ...u32(0), ...u32(0)] }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: v2Two, length: 16 }))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupSilf([...u32(0x00060000), ...u32(0), ...u32(0)]))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupSilf(v2))).toBeNull();
  });
});
