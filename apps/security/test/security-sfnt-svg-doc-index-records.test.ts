// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

type Entry = [number, number, number, number];

const font = (svgLength: number, version: number, indexOffset: number, entries: Entry[], reserved = 0): Uint8Array => {
  const bytes = new Uint8Array(100 + svgLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "SVG ");
  view.setUint32(36, 100);
  view.setUint32(40, svgLength);
  if (svgLength >= 2) view.setUint16(100, version);
  if (svgLength >= 6) view.setUint32(102, indexOffset);
  if (svgLength >= 10) view.setUint32(106, reserved);
  if (indexOffset + 2 <= svgLength) view.setUint16(100 + indexOffset, entries.length);
  entries.forEach(([startGlyph, endGlyph, docOffset, docLength], entry) => {
    const at = 100 + indexOffset + 2 + 12 * entry;
    if (at + 12 > 100 + svgLength) return;
    view.setUint16(at, startGlyph);
    view.setUint16(at + 2, endGlyph);
    view.setUint32(at + 4, docOffset);
    view.setUint32(at + 8, docLength);
  });
  return bytes;
};

describe('scanner sfnt SVG document index records (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every SVG document index record it declares fits inside the table", () => {
    expect(wellFormedImage("a.ttf", font(12, 0, 10, []))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(26, 0, 10, [[1, 3, 14, 2]]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(40, 0, 10, [[1, 3, 26, 2], [4, 4, 28, 2]]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, 0, 0, []))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 0, 9, []))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 0, 11, []))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 0, 10, [[1, 3, 26, 2], [4, 4, 28, 2]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(26, 0, 10, [[3, 1, 14, 2]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(40, 0, 10, [[1, 3, 26, 2], [3, 4, 28, 2]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(26, 0, 10, [[1, 3, 13, 2]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(26, 0, 10, [[1, 3, 14, 0]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(25, 0, 10, [[1, 3, 14, 2]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(26, 1, 10, [[1, 3, 14, 2]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(26, 0, 10, [[1, 3, 14, 2]], 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(9, 0, 10, []))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0, 10, []))).toBeNull();
  });
});
