// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a head table at 44, plus a cvar table at 100. The cvar
// header is 8 bytes (majorVersion 1, minorVersion 0, tupleVariationCount
// with a shared-point-numbers flag in the top bit and the tuple count in
// the low 12 bits, dataOffset). Each tuple variation header is at least
// 4 bytes (variationDataSize, tupleIndex), and the serialized variation
// data starts at dataOffset.
type Setup = (view: DataView, offset: number) => void;
const font = (cvarLength: number, setup?: Setup): Uint8Array => {
  const bytes = new Uint8Array(100 + Math.ceil(cvarLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "cvar");
  view.setUint32(36, 100);
  view.setUint32(40, cvarLength);
  if (cvarLength >= 2) view.setUint16(100, 1);
  setup?.(view, 100);
  return bytes;
};
const header = (count: number, dataOffset: number, firstSize = 0): Setup => (view, offset) => {
  view.setUint16(offset + 4, count);
  view.setUint16(offset + 6, dataOffset);
  if (count !== 0) view.setUint16(offset + 8, firstSize);
};

describe("sfnt cvar tuple data offset", () => {
  it("accepts valid cvar tables", () => {
    expect(wellFormedImage("a.ttf", font(8, header(0, 8)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, header(1, 12, 4)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(24, header(2, 16, 8)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, header(0x8001, 12, 4)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, header(1, 16, 4)))).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        font(24, (view, offset) => {
          view.setUint16(offset + 4, 2);
          view.setUint16(offset + 6, 16);
          view.setUint16(offset + 8, 4);
          view.setUint16(offset + 12, 4);
        }),
      ),
    ).toBe("sfnt");
  });
  it("rejects truncated headers and tuple data that does not fit", () => {
    expect(wellFormedImage("a.ttf", font(0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, (v, o) => v.setUint16(o, 2)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, (v, o) => v.setUint16(o + 2, 1)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, header(0, 0)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, header(1, 8, 4)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, header(2, 12, 4)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, header(1, 20, 4)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, header(1, 12, 5)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, header(0x0fff, 12, 4)))).toBeNull();
    // Later tuples count too: the sum of all variation sizes must fit.
    expect(
      wellFormedImage(
        "a.ttf",
        font(20, (view, offset) => {
          view.setUint16(offset + 4, 2);
          view.setUint16(offset + 6, 16);
          view.setUint16(offset + 12, 100);
        }),
      ),
    ).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        font(24, (view, offset) => {
          view.setUint16(offset + 4, 2);
          view.setUint16(offset + 6, 16);
          view.setUint16(offset + 8, 5);
          view.setUint16(offset + 12, 4);
        }),
      ),
    ).toBeNull();
  });
});
