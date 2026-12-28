// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (version: number, numGlyphs: number, maxpLength = 32): Uint8Array => {
  const bytes = new Uint8Array(100 + maxpLength + ((4 - (maxpLength % 4)) % 4));
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  bytes.set([0x68, 0x65, 0x61, 0x64], 12);
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  bytes.set([0x6d, 0x61, 0x78, 0x70], 28);
  view.setUint32(36, 100);
  view.setUint32(40, maxpLength);
  view.setUint32(100, version);
  if (maxpLength >= 6) view.setUint16(104, numGlyphs);
  return bytes;
};

describe('scanner sfnt maxp table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its maxp version and glyph count are real", () => {
    expect(wellFormedImage("a.ttf", font(0x00010000, 1))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(0x00005000, 1, 6))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x00000000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00020000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00010000, 0))).toBeNull();
    expect(wellFormedImage("a.otf", font(0x00005000, 0, 6))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00010000, 1, 6))).toBeNull();
    const headOnly = font(0x00010000, 1);
    new DataView(headOnly.buffer).setUint16(4, 1);
    expect(wellFormedImage("a.ttf", headOnly.subarray(0, 100))).toBeNull();
  });
});
