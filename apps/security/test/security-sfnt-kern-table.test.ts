// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (kernLength: number, version: number): Uint8Array => {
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
  if (kernLength >= 2) view.setUint16(100, version);
  if (kernLength >= 4) view.setUint16(102, 1);
  return bytes;
};

describe('scanner sfnt kern table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its kern table carries the version 0 header", () => {
    expect(wellFormedImage("a.ttf", font(4, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(3, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0))).toBeNull();
  });
});
