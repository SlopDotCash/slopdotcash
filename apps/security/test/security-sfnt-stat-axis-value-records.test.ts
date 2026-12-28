// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (statLength: number, axisSize: number, axisCount: number, axesOffset: number, valueCount: number, valuesOffset: number, valueOffsets: number[] = []): Uint8Array => {
  const bytes = new Uint8Array(100 + statLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "STAT");
  view.setUint32(36, 100);
  view.setUint32(40, statLength);
  if (statLength >= 18) {
    view.setUint16(100, 1);
    view.setUint16(104, axisSize);
    view.setUint16(106, axisCount);
    view.setUint32(108, axesOffset);
    view.setUint16(112, valueCount);
    view.setUint32(114, valuesOffset);
    valueOffsets.forEach((offset, index) => {
      if (valuesOffset + 2 * index + 2 <= statLength) view.setUint16(100 + valuesOffset + 2 * index, offset);
    });
  }
  return bytes;
};

describe('scanner sfnt STAT axis and value records (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its STAT table holds every axis and value record it declares", () => {
    expect(wellFormedImage("a.ttf", font(20, 8, 0, 0, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(28, 8, 1, 20, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 8, 1, 20, 1, 28, [30]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 8, 1, 20, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, 4, 1, 20, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, 8, 1, 0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, 8, 1, 10, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(30, 8, 1, 20, 1, 30, [28]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, 8, 1, 20, 1, 28, [0]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, 8, 1, 20, 1, 28, [32]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(17, 8, 0, 0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 8, 0, 0, 0, 0))).toBeNull();
  });
});
