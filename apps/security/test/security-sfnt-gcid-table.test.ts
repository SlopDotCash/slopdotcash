// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a gcid table at 56 whose
// declared length and header fields are given. The AAT gcid header is
// version (uint16, 0), format (uint16, 0), size (uint32, the table length),
// a uint16 registry ID and 64-byte registry name, a uint16 order ID and
// 64-byte order name, a uint16 supplement version and a uint16 count, then
// one uint16 CID per counted glyph: 144 bytes before the CID array.
const font = (gcidLength: number, version = 0, format = 0, size = gcidLength, count = 0): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(gcidLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "gcid");
  view.setUint32(36, 56);
  view.setUint32(40, gcidLength);
  if (gcidLength >= 2) view.setUint16(56, version);
  if (gcidLength >= 4) view.setUint16(58, format);
  if (gcidLength >= 8) view.setUint32(60, size);
  if (gcidLength >= 144) view.setUint16(56 + 142, count);
  return bytes;
};

describe('scanner sfnt gcid table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its gcid table carries the version 0 header its size declares", () => {
    expect(wellFormedImage("a.ttf", font(144))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(148, 0, 0, 148, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(144, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(144, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(144, 0, 0, 143))).toBeNull();
    expect(wellFormedImage("a.ttf", font(144, 0, 0, 145))).toBeNull();
    expect(wellFormedImage("a.ttf", font(140))).toBeNull();
    expect(wellFormedImage("a.ttf", font(144, 0, 0, 144, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0))).toBeNull();
    // No trailing bytes past the declared CID array either.
    expect(wellFormedImage("a.ttf", font(146, 0, 0, 146, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(148, 0, 0, 148, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(150, 0, 0, 150, 2))).toBeNull();
  });
});
