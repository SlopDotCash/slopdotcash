// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (glyfLength: number, header: ReadonlyArray<number>): Uint8Array => {
  const bytes = new Uint8Array(100 + glyfLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "glyf");
  view.setUint32(36, 100);
  view.setUint32(40, glyfLength);
  header.forEach((entry, i) => {
    if (2 * i + 2 <= glyfLength) view.setInt16(100 + 2 * i, entry);
  });
  return bytes;
};

describe('scanner sfnt glyf table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its glyf table starts with a real glyph header", () => {
    expect(wellFormedImage("a.ttf", font(12, [1, 0, 0, 100, 100]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, [-1, -50, -10, 50, 200]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0, []))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, [-2, 0, 0, 100, 100]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, [1, 100, 0, 0, 100]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, [1, 0, 100, 100, 0]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, [1, 0, 0, 100]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(2, [1]))).toBeNull();
  });
});
