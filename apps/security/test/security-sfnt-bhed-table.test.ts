// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const tag = (name: string): number[] => name.split("").map((char) => char.charCodeAt(0));

// Minimal sfnt: a 12-byte head table (unless headless), plus a bhed table
// holding the given bytes, truncated or zero-padded to the given length.
const font = (bhed?: { bytes: number[]; length?: number }, headless = false): Uint8Array => {
  const count = (headless ? 0 : 1) + (bhed === undefined ? 0 : 1);
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const bhedOffset = headOffset + (headless ? 0 : 12);
  const bhedLength = bhed === undefined ? 0 : (bhed.length ?? bhed.bytes.length);
  const bhedBytes = bhed === undefined ? [] : [...bhed.bytes.slice(0, bhedLength), ...new Array<number>(Math.max(0, bhedLength - bhed.bytes.length)).fill(0)];
  const bytes = [
    ...u32(0x00010000),
    ...u16(count),
    ...u16(0),
    ...u16(0),
    ...u16(0),
    ...(headless ? [] : [...tag("head"), ...u32(0), ...u32(headOffset), ...u32(12)]),
    ...(bhed === undefined ? [] : [...tag("bhed"), ...u32(0), ...u32(bhedOffset), ...u32(bhedLength)]),
    ...(headless ? [] : new Array<number>(12).fill(0)),
    ...bhedBytes,
  ];
  return new Uint8Array(bytes);
};

// A valid 54-byte bhed: byte-for-byte the head layout, version 1.0, the
// magic number at +12, unitsPerEm 1000 at +18, an ordered bounding box at
// +36..+42, and zero macStyle/direction/loc/glyph-format words at +44..+52.
const valid = (): number[] => {
  const bytes = new Array<number>(54).fill(0);
  bytes.splice(0, 4, ...u32(0x00010000));
  bytes.splice(12, 4, ...u32(0x5f0f3cf5));
  bytes.splice(18, 2, ...u16(1000));
  bytes.splice(36, 8, ...u16(0), ...u16(0), ...u16(1000), ...u16(1000));
  return bytes;
};
const mutated = (offset: number, value: number[]): number[] => {
  const bytes = valid();
  bytes.splice(offset, value.length, ...value);
  return bytes;
};

// Two bhed entries: a valid first header, then a second bhed carrying the
// given bytes. Every bhed entry must be validated, not just the first.
const fontDupBhed = (second: number[]): Uint8Array =>
  new Uint8Array([
    ...u32(0x00010000),
    ...u16(3),
    ...u16(0),
    ...u16(0),
    ...u16(0),
    ...tag("head"),
    ...u32(0),
    ...u32(60),
    ...u32(12),
    ...tag("bhed"),
    ...u32(0),
    ...u32(72),
    ...u32(54),
    ...tag("bhed"),
    ...u32(0),
    ...u32(128),
    ...u32(54),
    ...new Array<number>(12).fill(0),
    ...valid(),
    0,
    0,
    ...second,
  ]);

describe('scanner sfnt bhed table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its bhed table is a full version 1.0 bitmap header with the head magic number", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: valid() }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: valid() }, true))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(18, u16(16)) }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(18, u16(16384)) }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(44, u16(0x007f)) }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(48, u16(0xfffe)) }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(50, u16(1)) }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(0, u32(0)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(0, u32(0x00010001)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(0, u32(0x00020000)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: valid(), length: 0 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: valid(), length: 12 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: valid(), length: 53 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(12, u32(0)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(18, u16(0)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(18, u16(15)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(18, u16(16385)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(36, u16(1001)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(38, u16(1001)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(44, u16(0x0080)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(48, u16(3)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(50, u16(2)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ bytes: mutated(52, u16(1)) }))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupBhed(mutated(0, u32(0x00020000))))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupBhed(valid()))).toBeNull();
  });
});
