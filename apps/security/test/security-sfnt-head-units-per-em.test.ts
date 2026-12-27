// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const font = (unitsPerEm: number, headLength = 54): Uint8Array => {
  const head = new Array<number>(headLength).fill(0);
  if (headLength >= 20) [head[18], head[19]] = u16(unitsPerEm);
  return new Uint8Array([
    ...u32(0x00010000), ...u16(1), 0, 0, 0, 0, 0, 0,
    ...new TextEncoder().encode("head"), ...u32(0), ...u32(28), ...u32(headLength),
    ...head,
  ]);
};

describe('scanner SFNT head unitsPerEm (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an SFNT font as media only when its head table carries a unitsPerEm in the OpenType range 16..16384", () => {
    expect(wellFormedImage("a.ttf", font(1000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16384))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(15))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16385))).toBeNull();
    expect(wellFormedImage("a.ttf", font(65535))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1000, 12))).toBeNull();
  });
});
