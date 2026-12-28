// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 54-byte head table at 44, plus a post table at 100 whose
// length and format (Fixed, first field) vary. The post header is 32 bytes;
// formats 1.0 (standard Macintosh glyph order) and 3.0 (no glyph names)
// carry nothing after it, so their table is exactly 32 bytes, while formats
// 2.0/2.5/4.0 append glyph data after the header.
const font = (format: number, postLength: number): Uint8Array => {
  const bytes = new Uint8Array(100 + Math.ceil(postLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "post");
  view.setUint32(36, 100);
  view.setUint32(40, postLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (postLength >= 4) view.setUint32(100, format);
  return bytes;
};

describe('scanner sfnt post format 1.0/3.0 length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when a post format 1.0 or 3.0 table is exactly its 32-byte header", () => {
    expect(wellFormedImage("a.ttf", font(0x00010000, 32))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x00030000, 32))).toBe("sfnt");
    // Formats that append glyph data after the header keep longer tables.
    expect(wellFormedImage("a.ttf", font(0x00020000, 36))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x00028000, 35))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x00040000, 36))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x00010000, 31))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00010000, 33))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00010000, 36))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00030000, 28))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00030000, 33))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x00030000, 64))).toBeNull();
  });
});
