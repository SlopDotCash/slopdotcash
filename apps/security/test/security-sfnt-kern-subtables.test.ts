// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (kernLength: number, nTables: number, version = 0): Uint8Array => {
  const bytes = new Uint8Array(100 + kernLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "kern");
  view.setUint32(36, 100);
  view.setUint32(40, kernLength);
  if (kernLength >= 4) { view.setUint32(100, version); view.setUint16(102, nTables); }
  return bytes;
};

describe('scanner sfnt kern subtables (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its kern table holds every subtable it declares", () => {
    expect(wellFormedImage("a.ttf", font(4, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(10, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(9, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(10, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(3, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0, 0x00010000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4, 0, 0x00020000))).toBeNull();
  });
});
