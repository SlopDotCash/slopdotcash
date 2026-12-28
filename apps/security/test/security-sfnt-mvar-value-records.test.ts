// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (mvarLength: number, recordSize: number, recordCount: number): Uint8Array => {
  const bytes = new Uint8Array(100 + mvarLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "MVAR");
  view.setUint32(36, 100);
  view.setUint32(40, mvarLength);
  if (mvarLength >= 10) {
    view.setUint16(100, 1);
    view.setUint16(106, recordSize);
    view.setUint16(108, recordCount);
  }
  return bytes;
};

describe('scanner sfnt MVAR value records (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its MVAR table holds every value record it declares", () => {
    // The MVAR header is 10 bytes, so an exactly 10 + size*count table is spec-valid.
    expect(wellFormedImage("a.ttf", font(10, 8, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(18, 8, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(26, 8, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, 8, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(17, 8, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(18, 8, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(18, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(9, 8, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 8, 0))).toBeNull();
  });
});
