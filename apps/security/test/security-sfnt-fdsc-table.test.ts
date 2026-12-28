// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (fdscLength: number, version: number, descriptorCount: number): Uint8Array => {
  const bytes = new Uint8Array(100 + fdscLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "fdsc");
  view.setUint32(36, 100);
  view.setUint32(40, fdscLength);
  if (fdscLength >= 4) view.setUint32(100, version);
  if (fdscLength >= 8) view.setUint32(104, descriptorCount);
  return bytes;
};

describe('scanner sfnt fdsc table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its fdsc table is version 1.0 with room for every descriptor record", () => {
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(24, 0x00010000, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00020000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0x00010000, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7, 0x00010000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00010000, 0))).toBeNull();
  });
});
