// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

type Range = readonly [number, number];

const font = (version: number, ranges: ReadonlyArray<Range>, length = 4 + 4 * ranges.length, declared = ranges.length): Uint8Array => {
  const bytes = new Uint8Array(100 + length);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "gasp");
  view.setUint32(36, 100);
  view.setUint32(40, length);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (length >= 2) view.setUint16(100, version);
  if (length >= 4) view.setUint16(102, declared);
  ranges.forEach(([ppem, behavior], index) => {
    if (8 + 4 * index <= length) view.setUint16(104 + 4 * index, ppem);
    if (8 + 4 * index <= length) view.setUint16(106 + 4 * index, behavior);
  });
  return bytes;
};

describe('scanner sfnt gasp table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its gasp table names a defined version with exactly its declared ranges in order", () => {
    expect(wellFormedImage("a.ttf", font(1, [[8, 0x0002], [0xffff, 0x000f]]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0, [[0xffff, 0x0003]]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(2, [[0xffff, 0x0003]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, [[0xffff, 0x0004]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, [[0xffff, 0x0010]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, [[8, 0x0002]], 8, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, [[8, 0x0002], [0xffff, 0x000f]], 16))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, [[16, 0x0002], [8, 0x000f]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, [[8, 0x0002], [8, 0x000f]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, []))).toBeNull();
  });
});
