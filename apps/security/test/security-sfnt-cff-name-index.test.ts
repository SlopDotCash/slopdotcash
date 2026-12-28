// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (cff: ReadonlyArray<number> | null): Uint8Array => {
  const count = cff === null ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const cffOffset = directoryEnd + 56;
  const bytes = new Uint8Array(cff === null ? directoryEnd + 54 : cffOffset + cff.length);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x4f54544f);
  view.setUint16(4, count);
  tag(12, "head");
  view.setUint32(20, directoryEnd);
  view.setUint32(24, 54);
  if (cff !== null) {
    tag(28, "CFF ");
    view.setUint32(36, cffOffset);
    view.setUint32(40, cff.length);
    bytes.set(cff, cffOffset);
  }
  return bytes;
};

// CFF 1.0 header (major, minor, hdrSize, offSize), then the Name INDEX:
// count, offSize, count + 1 offsets (first is 1), then the name bytes.
const valid = [1, 0, 4, 1, 0, 1, 1, 1, 2, 0x41];

describe('scanner sfnt CFF Name INDEX (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its CFF Name INDEX fits inside the table", () => {
    expect(wellFormedImage("a.otf", font(null))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(valid))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font([1, 0, 4, 2, 0, 2, 2, 0, 1, 0, 3, 0, 5, 0x41, 0x42, 0x43, 0x44]))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font([1, 0, 3, 1, 0, 1, 1, 1, 2, 0x41]))).toBeNull();
    expect(wellFormedImage("a.otf", font([1, 0, 40, 1, 0, 1, 1, 1, 2, 0x41]))).toBeNull();
    expect(wellFormedImage("a.otf", font([1, 0, 4, 0, 0, 1, 1, 1, 2, 0x41]))).toBeNull();
    expect(wellFormedImage("a.otf", font([1, 0, 4, 5, 0, 1, 1, 1, 2, 0x41]))).toBeNull();
    expect(wellFormedImage("a.otf", font([1, 0, 4, 1, 0, 0, 1, 1, 2, 0x41]))).toBeNull();
    expect(wellFormedImage("a.otf", font([1, 0, 4, 1, 0, 1, 0, 1, 2, 0x41]))).toBeNull();
    expect(wellFormedImage("a.otf", font([1, 0, 4, 1, 0, 1, 5, 1, 2, 0x41]))).toBeNull();
    expect(wellFormedImage("a.otf", font([1, 0, 4, 1, 0, 1, 1, 2, 3, 0x41]))).toBeNull();
    expect(wellFormedImage("a.otf", font([1, 0, 4, 1, 0, 2, 1, 1, 3, 2, 0x41, 0x42]))).toBeNull();
    expect(wellFormedImage("a.otf", font([1, 0, 4, 1, 0, 1, 1, 1, 9, 0x41]))).toBeNull();
    expect(wellFormedImage("a.otf", font([1, 0, 4, 1, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.otf", font([2, 0, 4, 1, 0, 1, 1, 1, 2, 0x41]))).toBeNull();
  });
});
