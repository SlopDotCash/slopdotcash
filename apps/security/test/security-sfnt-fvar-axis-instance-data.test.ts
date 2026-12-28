// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (fvarLength: number, axesOffset: number, axisCount: number, axisSize: number, instanceCount: number, instanceSize: number): Uint8Array => {
  const bytes = new Uint8Array(100 + fvarLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "fvar");
  view.setUint32(36, 100);
  view.setUint32(40, fvarLength);
  if (fvarLength >= 16) {
    view.setUint16(100, 1);
    view.setUint16(104, axesOffset);
    view.setUint16(108, axisCount);
    view.setUint16(110, axisSize);
    view.setUint16(112, instanceCount);
    view.setUint16(114, instanceSize);
  }
  return bytes;
};

describe('scanner sfnt fvar axis/instance data (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its fvar table holds every axis and instance record it declares", () => {
    expect(wellFormedImage("a.ttf", font(16, 16, 0, 20, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(36, 16, 1, 20, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(44, 16, 1, 20, 1, 8))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(56, 16, 2, 20, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 16, 1, 20, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(35, 16, 1, 20, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(43, 16, 1, 20, 1, 8))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 17, 0, 20, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 8, 1, 20, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(15, 16, 0, 20, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 16, 0, 20, 0, 0))).toBeNull();
    // Record sizes must hold an actual record: an axis record is 20 bytes
    // and an instance record at least 4 + 4 * axisCount bytes.
    expect(wellFormedImage("a.ttf", font(16, 16, 1, 0, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 16, 1, 19, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(44, 16, 1, 20, 1, 7))).toBeNull();
  });
});
