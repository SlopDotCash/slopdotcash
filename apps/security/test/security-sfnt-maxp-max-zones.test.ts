// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (maxpLength: number, version: number, maxZones: number): Uint8Array => {
  const bytes = new Uint8Array(100 + maxpLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "maxp");
  view.setUint32(36, 100);
  view.setUint32(40, maxpLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  view.setUint32(100, version);
  if (maxpLength >= 6) view.setUint16(104, 1);
  if (maxpLength >= 16) view.setUint16(114, maxZones);
  return bytes;
};

describe('scanner sfnt maxp maxZones (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when a version 1.0 maxp table declares one or two zones", () => {
    expect(wellFormedImage("a.ttf", font(32, 0x00010000, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 0x00010000, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(6, 0x00005000, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 0x00010000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, 0x00010000, 3))).toBeNull();
    // A truncated version 1.0 maxp (32 bytes defined) is not exempt.
    expect(wellFormedImage("a.ttf", font(16, 0x00010000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(31, 0x00010000, 2))).toBeNull();
    // Bitmap-only layout (bhed/bdat/bloc, no glyf) may declare zero zones;
    // adding glyf outlines or a third zone value may not.
    const bitmap = (zones: number, glyf = false): Uint8Array => {
      const tags: Array<[string, number]> = [["bhed", 54], ["bdat", 4], ["bloc", 4], ["maxp", 32]];
      if (glyf) tags.push(["glyf", 4]);
      const directoryEnd = 12 + 16 * tags.length;
      const bytes = new Uint8Array(directoryEnd + 56 + 4 + 4 + 32 + (glyf ? 4 : 0));
      const view = new DataView(bytes.buffer);
      view.setUint32(0, 0x00010000);
      view.setUint16(4, tags.length);
      let at = directoryEnd;
      tags.forEach(([name, length], i) => {
        bytes.set(new TextEncoder().encode(name), 12 + 16 * i);
        view.setUint32(12 + 16 * i + 8, at);
        view.setUint32(12 + 16 * i + 12, length);
        if (name === "bhed") { view.setUint32(at, 0x00010000); view.setUint32(at + 12, 0x5f0f3cf5); view.setUint16(at + 18, 1000); }
        if (name === "maxp") { view.setUint32(at, 0x00010000); view.setUint16(at + 4, 1); view.setUint16(at + 14, zones); }
        at += Math.ceil(length / 4) * 4;
      });
      return bytes;
    };
    expect(wellFormedImage("bitmap.TTF", bitmap(0))).toBe("sfnt");
    expect(wellFormedImage("bitmap.TTF", bitmap(0, true))).toBeNull();
    expect(wellFormedImage("bitmap.TTF", bitmap(3))).toBeNull();
  });
});
