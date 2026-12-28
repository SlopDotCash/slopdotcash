
// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (mortLength: number, version: number, chains: number): Uint8Array => {
  const bytes = new Uint8Array(100 + mortLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "mort");
  view.setUint32(36, 100);
  view.setUint32(40, mortLength);
  if (mortLength >= 4) view.setUint32(100, version);
  if (mortLength >= 8) view.setUint32(104, chains);
  return bytes;
};

describe('scanner sfnt mort table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its mort table is version 1.0 with room for every chain header it declares", () => {
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 0x00010000, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00020000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 0x00010000, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7, 0x00010000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00010000, 0))).toBeNull();
  });
});
