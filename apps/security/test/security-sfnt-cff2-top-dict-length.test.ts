// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a head table at 44, plus a CFF2 table at 100. The CFF2
// header is 5 bytes (majorVersion 2, minorVersion 0, headerSize,
// topDictLength); the Top DICT follows the header and runs for
// topDictLength bytes, so headerSize + topDictLength must land inside
// the table and the Top DICT must not be empty.
type Setup = (view: DataView, offset: number) => void;
const font = (cff2Length: number, setup?: Setup, extra?: Setup): Uint8Array => {
  const bytes = new Uint8Array(100 + Math.ceil(cff2Length / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x4f54544f);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "CFF2");
  view.setUint32(36, 100);
  view.setUint32(40, cff2Length);
  if (cff2Length >= 5) bytes.set([2, 0, 5, 0, 1], 100);
  // FontDICT INDEX after a 1-byte Top DICT at +6: count 1, offSize 1,
  // offsets 1 and 2, one data byte.
  if (cff2Length >= 14) bytes.set([0, 0, 0, 1, 1, 1, 2, 0x0e], 106);
  setup?.(view, 100);
  extra?.(view, 100);
  return bytes;
};
const header = (headerSize: number, topDictLength: number): Setup => (view, offset) => {
  view.setUint8(offset + 2, headerSize);
  view.setUint16(offset + 3, topDictLength);
};

describe("sfnt CFF2 top dict length", () => {
  it("accepts valid CFF2 tables", () => {
    expect(wellFormedImage("a.otf", font(14, header(5, 1)))).toBe("sfnt");
    // A table ending exactly at the Top DICT, with no FontDICT INDEX, fails.
    expect(wellFormedImage("a.otf", font(6, header(5, 1)))).toBeNull();
    expect(wellFormedImage("a.otf", font(16, header(5, 11)))).toBeNull();
    expect(wellFormedImage("a.otf", font(14, header(5, 1), (v, o) => v.setUint32(o + 6, 0)))).toBeNull();
    expect(wellFormedImage("a.otf", font(14, header(5, 1), (v, o) => v.setUint8(o + 10, 5)))).toBeNull();
    expect(wellFormedImage("a.otf", font(14, header(5, 1), (v, o) => v.setUint8(o + 12, 9)))).toBeNull();
  });
  it("rejects truncated headers and a Top DICT that does not fit", () => {
    expect(wellFormedImage("a.otf", font(0))).toBeNull();
    expect(wellFormedImage("a.otf", font(4))).toBeNull();
    expect(wellFormedImage("a.otf", font(6, (v, o) => v.setUint8(o, 1)))).toBeNull();
    expect(wellFormedImage("a.otf", font(6, (v, o) => v.setUint8(o + 1, 1)))).toBeNull();
    expect(wellFormedImage("a.otf", font(16, header(4, 4)))).toBeNull();
    expect(wellFormedImage("a.otf", font(16, header(0, 4)))).toBeNull();
    expect(wellFormedImage("a.otf", font(16, header(5, 0)))).toBeNull();
    expect(wellFormedImage("a.otf", font(16, header(5, 12)))).toBeNull();
    expect(wellFormedImage("a.otf", font(16, header(12, 8)))).toBeNull();
    expect(wellFormedImage("a.otf", font(16, header(5, 0xffff)))).toBeNull();
  });
});
