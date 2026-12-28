// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a VVAR table at 56. The
// VVAR header is 24 bytes: major/minor version, then Offset32 fields for the
// item variation store and the advance-height, tsb, bsb, and vOrg delta-set
// index maps. A mapping offset may be NULL (0); any other offset names a
// subtable inside the VVAR table, after its header.
const font = (vvarLength: number, offsets: readonly number[] = []): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(vvarLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "VVAR");
  view.setUint32(36, 56);
  view.setUint32(40, vvarLength);
  if (vvarLength >= 2) view.setUint16(56, 1);
  offsets.forEach((offset, index) => {
    if (vvarLength >= 8 + 4 * index) view.setUint32(60 + 4 * index, offset);
  });
  return bytes;
};

describe('scanner sfnt VVAR subtable offsets (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every VVAR subtable offset is NULL or lands inside the table", () => {
    expect(wellFormedImage("a.ttf", font(24))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, [24]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(44, [24, 32, 0, 36, 40]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, [32]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [24, 4096]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [24, 0, 8]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [24, 0, 0, 20]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [24, 0, 0, 0, 999]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, [23]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, [24]))).toBeNull();
  });
});
