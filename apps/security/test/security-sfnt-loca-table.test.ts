// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (locaLength: number, format: number, entries: ReadonlyArray<number>, headLength = 54): Uint8Array => {
  const bytes = new Uint8Array(100 + locaLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, headLength);
  view.setUint16(94, format);
  tag(28, "loca");
  view.setUint32(36, 100);
  view.setUint32(40, locaLength);
  entries.forEach((entry, i) => {
    if (format === 1 && 4 * i + 4 <= locaLength) view.setUint32(100 + 4 * i, entry);
    if (format === 0 && 2 * i + 2 <= locaLength) view.setUint16(100 + 2 * i, entry);
  });
  return bytes;
};

describe('scanner sfnt loca table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its loca offsets start at 0 and never decrease", () => {
    expect(wellFormedImage("a.ttf", font(6, 0, [0, 5, 10]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4, 0, [0, 0]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, 1, [0, 10, 20]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(6, 0, [0, 10, 5]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0, [1, 5]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(5, 0, [0, 5]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(2, 0, [0]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0, []))).toBeNull();
    expect(wellFormedImage("a.ttf", font(10, 1, [0, 10]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 1, [0, 20, 10]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(6, 2, [0, 5, 10]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(6, 0, [0, 5, 10], 12))).toBeNull();
  });
});
