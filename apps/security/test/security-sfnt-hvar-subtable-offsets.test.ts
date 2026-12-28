// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus an HVAR table at 56. The
// HVAR header is 20 bytes: major/minor version, then Offset32 fields for the
// item variation store and the advance-width, lsb, and rsb delta-set index
// maps. A mapping offset may be NULL (0); any other offset names a subtable
// inside the HVAR table, after its header.
const font = (hvarLength: number, offsets: readonly number[] = []): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(hvarLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "HVAR");
  view.setUint32(36, 56);
  view.setUint32(40, hvarLength);
  if (hvarLength >= 2) view.setUint16(56, 1);
  offsets.forEach((offset, index) => {
    if (hvarLength >= 8 + 4 * index) view.setUint32(60 + 4 * index, offset);
  });
  return bytes;
};

describe('scanner sfnt HVAR subtable offsets (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every HVAR subtable offset is NULL or lands inside the table", () => {
    expect(wellFormedImage("a.ttf", font(20))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(28, [20]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(36, [20, 28, 0, 32]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(28, [28]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, [20, 4096]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, [20, 0, 8]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, [19]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, [20]))).toBeNull();
  });
});
