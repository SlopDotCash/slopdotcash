// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (mergLength: number, version: number, mergeClassCount: number, mergeDataOffset: number): Uint8Array => {
  const bytes = new Uint8Array(100 + mergLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "MERG");
  view.setUint32(36, 100);
  view.setUint32(40, mergLength);
  if (mergLength >= 2) view.setUint16(100, version);
  if (mergLength >= 4) view.setUint16(102, mergeClassCount);
  if (mergLength >= 6) view.setUint16(104, mergeDataOffset);
  return bytes;
};

describe('scanner sfnt MERG table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its MERG table is version 0 with room for its merge data", () => {
    expect(wellFormedImage("a.ttf", font(11, 0, 1, 10))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(14, 0, 2, 10))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(10, 0, 0, 10))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(11, 1, 1, 10))).toBeNull();
    expect(wellFormedImage("a.ttf", font(9, 0, 0, 10))).toBeNull();
    expect(wellFormedImage("a.ttf", font(13, 0, 2, 10))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, 0, 1, 9))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, 0, 1, 11))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0, 1, 10))).toBeNull();
  });
});
