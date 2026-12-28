// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a MATH table at 56. The
// MATH header is version 1.0 (10 bytes): major/minor version, then Offset16
// fields naming the MathConstants, MathGlyphInfo, and MathVariants
// subtables. A subtable offset may be NULL (0); any other offset names a
// subtable inside the MATH table, after its header.
const font = (mathLength: number, minor = 0, offsets: readonly number[] = []): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(mathLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "MATH");
  view.setUint32(36, 56);
  view.setUint32(40, mathLength);
  if (mathLength >= 2) view.setUint16(56, 1);
  if (mathLength >= 4) view.setUint16(58, minor);
  offsets.forEach((offset, index) => {
    if (mathLength >= 6 + 2 * index) view.setUint16(60 + 2 * index, offset);
  });
  return bytes;
};

describe('scanner sfnt MATH subtable offsets (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every MATH subtable offset is NULL or lands inside the table", () => {
    expect(wellFormedImage("a.ttf", font(10))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(224, 0, [10]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(18, 0, [0, 10, 0]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 0, [0, 0, 10]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(234, 0, [10, 0, 224]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0, [15]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [0, 15]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [0, 0, 15]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(223, 0, [10]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(17, 0, [0, 10]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(19, 0, [0, 0, 10]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [16]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [10, 4096]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [10, 0, 4]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0, [8]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(10, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8))).toBeNull();
  });
});
