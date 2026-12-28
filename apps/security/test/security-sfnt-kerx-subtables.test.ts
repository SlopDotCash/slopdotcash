// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (kerxLength: number, version: number, subtableCount: number, subLengths: number[], padding = 0): Uint8Array => {
  const bytes = new Uint8Array(100 + kerxLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "kerx");
  view.setUint32(36, 100);
  view.setUint32(40, kerxLength);
  if (kerxLength >= 2) view.setUint16(100, version);
  if (kerxLength >= 4) view.setUint16(102, padding);
  if (kerxLength >= 8) view.setUint32(104, subtableCount);
  let offset = 108;
  for (const subLength of subLengths) {
    if (offset + 4 <= 100 + kerxLength) view.setUint32(offset, subLength);
    offset += Math.max(subLength, 8);
  }
  return bytes;
};

describe('scanner sfnt kerx subtables (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every kerx subtable it declares fits inside the table", () => {
    expect(wellFormedImage("a.ttf", font(8, 2, 0, []))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 2, 1, [8]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(24, 4, 2, [8, 8]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 2, 1, [12]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, 2, 1, [8]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(15, 2, 1, [8]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 2, 1, [0]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 2, 1, [7]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 2, 1, [9]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 2, 2, [8, 8]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 2, 2, [8, 9]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 3, 1, [8]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 2, 1, [8], 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7, 2, 0, []))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 2, 0, []))).toBeNull();
  });
});
