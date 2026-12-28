// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a BASE table at 56.
// BASE version 1.0 has an 8-byte header (major, minor, horizAxisOffset,
// vertAxisOffset); version 1.1 adds a 32-bit itemVarStoreOffset for a
// 12-byte header. Offsets are from the BASE start, 0 = null; an Axis
// table holds two Offset16 fields.
type Setup = (view: DataView, offset: number) => void;
const font = (baseLength: number, setup?: Setup): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(baseLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "BASE");
  view.setUint32(36, 56);
  view.setUint32(40, baseLength);
  if (baseLength >= 2) view.setUint16(56, 1);
  setup?.(view, 56);
  return bytes;
};

describe("sfnt BASE axis offsets", () => {
  it("accepts valid BASE tables", () => {
    expect(wellFormedImage("a.ttf", font(8))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, (v, o) => { v.setUint16(o + 4, 8); v.setUint16(o + 6, 12); }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, (v, o) => v.setUint16(o + 2, 1)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, (v, o) => { v.setUint16(o + 2, 1); v.setUint16(o + 4, 12); v.setUint32(o + 8, 16); }))).toBe("sfnt");
  });
  it("rejects truncated headers and offsets that do not resolve inside the table", () => {
    expect(wellFormedImage("a.ttf", font(0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(6))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, (v, o) => v.setUint16(o, 2)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, (v, o) => v.setUint16(o + 2, 2)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, (v, o) => v.setUint16(o + 2, 1)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, (v, o) => v.setUint16(o + 4, 4)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, (v, o) => v.setUint16(o + 6, 16)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, (v, o) => v.setUint16(o + 4, 14)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, (v, o) => v.setUint16(o + 6, 4096)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, (v, o) => { v.setUint16(o + 2, 1); v.setUint32(o + 8, 8); }))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, (v, o) => { v.setUint16(o + 2, 1); v.setUint32(o + 8, 20); }))).toBeNull();
  });
});
