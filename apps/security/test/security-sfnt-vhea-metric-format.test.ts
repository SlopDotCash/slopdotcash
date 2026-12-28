// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (length: number, version: number, reserved: number, metricDataFormat: number, numOfLongVerMetrics: number): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(length / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "vhea");
  view.setUint32(36, 56);
  view.setUint32(40, length);
  if (length >= 4) view.setUint32(56, version);
  if (length >= 32) view.setUint32(56 + 28, reserved);
  if (length >= 34) view.setUint16(56 + 32, metricDataFormat);
  if (length >= 36) view.setUint16(56 + 34, numOfLongVerMetrics);
  return bytes;
};

describe('scanner sfnt vhea metric format (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its vhea table names metric format 0 with long vertical metrics", () => {
    expect(wellFormedImage("a.ttf", font(36, 0x00010000, 0, 0, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(36, 0x00011000, 0, 0, 12))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(36, 0x00010000, 0, 1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 0x00010000, 0, 0xffff, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 0x00010000, 0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 0x00010000, 1, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(35, 0x00010000, 0, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(40, 0x00010000, 0, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 0x00020000, 0, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 0, 0, 1))).toBeNull();
  });
});
