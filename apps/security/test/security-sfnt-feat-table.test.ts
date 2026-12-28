// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (featLength: number, version: number, featureNameCount: number, reserved = 0): Uint8Array => {
  const bytes = new Uint8Array(100 + featLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "feat");
  view.setUint32(36, 100);
  view.setUint32(40, featLength);
  if (featLength >= 4) view.setUint32(100, version);
  if (featLength >= 6) view.setUint16(104, featureNameCount);
  if (featLength >= 8) view.setUint16(106, reserved);
  if (featLength >= 12) view.setUint32(108, reserved);
  return bytes;
};

describe('scanner sfnt feat table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its feat table is version 1.0 with zero reserved fields and room for every feature-name record", () => {
    expect(wellFormedImage("a.ttf", font(12, 0x00010000, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(36, 0x00010000, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 0x00020000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 0x00010000, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 0x00010000, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, 0x00010000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00010000, 0))).toBeNull();
  });
});
