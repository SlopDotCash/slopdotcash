// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The GIF logical screen descriptor's background color index (byte 11) is an
// index into the global color table, whose entry count is
// 2 ** ((packed & 0x07) + 1) when the global color table flag (0x80) is set.
// An index at or past that count names no color in the table.
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));

// 1x1 GIF89a; gctSize is the packed size field (table holds 2 ** (gctSize + 1)
// colors), or null for no global color table.
const gif = (background: number, gctSize: number | null): Uint8Array => {
  const packed = gctSize === null ? 0x70 : 0x80 | 0x70 | gctSize;
  const table = gctSize === null ? [] : new Array<number>(3 * 2 ** (gctSize + 1)).fill(0);
  const image = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0, 0x3b];
  return new Uint8Array([...ascii("GIF89a"), 1, 0, 1, 0, packed, background, 0, ...table, ...image]);
};

describe('scanner gif background color index (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a background index inside the global color table", () => {
    expect(wellFormedImage("a.gif", gif(0, 0))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(1, 0))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(255, 7))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, null))).toBe("gif");
  });
  it("rejects a background index past the global color table", () => {
    expect(wellFormedImage("a.gif", gif(2, 0))).toBeNull();
    expect(wellFormedImage("a.gif", gif(255, 0))).toBeNull();
    expect(wellFormedImage("a.gif", gif(4, 1))).toBeNull();
  });
});
