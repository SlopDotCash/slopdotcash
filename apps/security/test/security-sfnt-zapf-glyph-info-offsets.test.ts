// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (zapf: Uint8Array): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(zapf.length / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "Zapf");
  view.setUint32(36, 56);
  view.setUint32(40, zapf.length);
  bytes.set(zapf, 56);
  return bytes;
};

const zapf1 = (offsets: number[], extraLength = 16): Uint8Array => {
  const bytes = new Uint8Array(10 + 4 * offsets.length + extraLength);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 1);
  view.setUint16(8, offsets.length);
  offsets.forEach((offset, index) => view.setUint32(10 + 4 * index, offset));
  return bytes;
};

describe('scanner sfnt Zapf glyph info offsets (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its Zapf table holds every glyph info record it indexes", () => {
    expect(wellFormedImage("a.ttf", font(zapf1([])))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(zapf1([14])))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(zapf1([0, 18])))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(zapf1([14, 18]).slice(0, 16)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(zapf1([10])))).toBeNull();
    expect(wellFormedImage("a.ttf", font(zapf1([100])))).toBeNull();
    expect(wellFormedImage("a.ttf", font(zapf1([14], 1)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(zapf1([14], 8)))).toBeNull(); // truncated info record
    // Version 2 carries a lookup format at +8, not the v1 glyph offset
    // array, so it is admitted on header shape: known format only.
    const zapf2 = (format: number): Uint8Array => {
      const bytes = new Uint8Array(10);
      const view = new DataView(bytes.buffer);
      view.setUint16(0, 2);
      view.setUint16(8, format);
      return bytes;
    };
    expect(wellFormedImage("a.ttf", font(zapf2(0)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(zapf2(8)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(zapf2(1)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(zapf2(0).slice(0, 9)))).toBeNull();
  });
});
