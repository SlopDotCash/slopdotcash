// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (hheaLength: number, hheaVersion: number, numberOfHMetrics: number): Uint8Array => {
  const bytes = new Uint8Array(100 + hheaLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "hhea");
  view.setUint32(36, 100);
  view.setUint32(40, hheaLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  view.setUint32(100, hheaVersion);
  view.setInt16(104, 800);
  view.setInt16(106, -200);
  view.setUint16(110, 1000);
  view.setInt16(118, 1);
  if (hheaLength >= 36) view.setUint16(134, numberOfHMetrics);
  return bytes;
};

describe('scanner sfnt hhea table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its hhea table has the fixed 36-byte version 1.0 layout with horizontal metrics", () => {
    expect(wellFormedImage("a.ttf", font(36, 0x00010000, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 0x00010000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 0x00020000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 0x00010000, 0))).toBeNull();
  });
});
