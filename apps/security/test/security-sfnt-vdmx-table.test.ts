// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (vdmxLength: number, version: number, numRecs: number, numRatios: number): Uint8Array => {
  const bytes = new Uint8Array(100 + vdmxLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "VDMX");
  view.setUint32(36, 100);
  view.setUint32(40, vdmxLength);
  if (vdmxLength >= 2) view.setUint16(100, version);
  if (vdmxLength >= 4) view.setUint16(102, numRecs);
  if (vdmxLength >= 6) view.setUint16(104, numRatios);
  return bytes;
};

describe('scanner sfnt VDMX table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its VDMX table is version 0 or 1 with room for every ratio record and offset", () => {
    expect(wellFormedImage("a.ttf", font(12, 0, 1, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 1, 1, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(14, 0, 2, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, 2, 1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 0, 100, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(15, 1, 1, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(13, 0, 2, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(5, 0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0, 0, 0))).toBeNull();
  });
});
