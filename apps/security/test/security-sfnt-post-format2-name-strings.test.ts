// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a post table at 56. The post
// header is 32 bytes (format Fixed first); format 2.0 then carries a uint16
// numGlyphs and one uint16 glyphNameIndex per glyph. Indices below 258 name
// standard Macintosh glyphs; indices from 258 up name Pascal strings stored
// after the index array, in order.
const font = (post: ReadonlyArray<number>): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(post.length / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "post");
  view.setUint32(36, 56);
  view.setUint32(40, post.length);
  bytes.set(post, 56);
  return bytes;
};

const post2 = (indices: ReadonlyArray<number>, strings: ReadonlyArray<number> = []): number[] => {
  const bytes = new Array<number>(34 + 2 * indices.length + strings.length).fill(0);
  const view = new DataView(new Uint8Array(bytes).buffer);
  view.setUint32(0, 0x00020000);
  view.setUint16(32, indices.length);
  indices.forEach((index, i) => view.setUint16(34 + 2 * i, index));
  const out = [...new Uint8Array(view.buffer)];
  strings.forEach((byte, i) => (out[34 + 2 * indices.length + i] = byte));
  return out;
};

describe('scanner sfnt post format 2.0 name strings (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its post table holds every custom glyph name it indexes", () => {
    expect(wellFormedImage("a.ttf", font(post2([0, 257])))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(post2([258], [1, 0x41])))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(post2([259, 258], [1, 0x41, 2, 0x42, 0x43])))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(post2([258])))).toBeNull();
    expect(wellFormedImage("a.ttf", font(post2([259], [1, 0x41])))).toBeNull();
    expect(wellFormedImage("a.ttf", font(post2([258], [2, 0x41])))).toBeNull();
    expect(wellFormedImage("a.ttf", font(post2([258], [0])))).toBe("sfnt"); // empty custom name
    // Sparse indices: index 260 names the third stored string, so the gap
    // string must be stored too (here empty) or names would misalign.
    expect(wellFormedImage("a.ttf", font(post2([258, 260], [1, 0x41, 0, 1, 0x43])))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(post2([258, 260], [1, 0x41, 1, 0x43])))).toBeNull();
    expect(wellFormedImage("a.ttf", font(post2([300], [1, 0x41])))).toBeNull();
  });
});
