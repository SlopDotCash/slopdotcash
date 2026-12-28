// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (cpalLength: number, numPalettes: number, numColorRecords: number, recordsOffset: number): Uint8Array => {
  const bytes = new Uint8Array(100 + cpalLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "CPAL");
  view.setUint32(36, 100);
  view.setUint32(40, cpalLength);
  if (cpalLength >= 12) {
    view.setUint16(104, numPalettes);
    view.setUint16(106, numColorRecords);
    view.setUint32(108, recordsOffset);
  }
  return bytes;
};

describe('scanner sfnt CPAL color records (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its CPAL table holds every palette index and color record it declares", () => {
    expect(wellFormedImage("a.ttf", font(12, 0, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 2, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 1, 1, 16))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(13, 1, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 1, 2, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 1, 1, 18))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, 0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0, 0, 0))).toBeNull();
  });
});
