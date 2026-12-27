// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
// Minimal sfnt: 12-byte offset table + one 16-byte directory entry, head table at offset 28.
const sfnt = (tag: string, headLength: number, magic: number): Uint8Array => {
  const head = [...u32(0x00010000), ...u32(0), ...u32(0), ...u32(magic), ...u16(0x0800), ...u16(1000)];
  const body = head.slice(0, headLength);
  while (body.length < headLength) body.push(0);
  while (body.length % 4) body.push(0);
  return new Uint8Array([
    ...u32(0x00010000), ...u16(1), ...u16(16), ...u16(0), ...u16(0),
    ...new TextEncoder().encode(tag), ...u32(0), ...u32(28), ...u32(headLength),
    ...body,
  ]);
};

describe('scanner sfnt head magic number (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its head/bhed table carries magicNumber 0x5F0F3CF5", () => {
    expect(wellFormedImage("a.ttf", sfnt("head", 54, 0x5f0f3cf5))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt("bhed", 54, 0x5f0f3cf5))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt("head", 16, 0x5f0f3cf5))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", sfnt("head", 54, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt("head", 54, 0x5f0f3cf4))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt("head", 54, 0xf5c30f5f))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt("bhed", 54, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt("head", 12, 0x5f0f3cf5))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt("head", 15, 0x5f0f3cf5))).toBeNull();
  });
});
