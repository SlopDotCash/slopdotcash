// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (maxpLength: number, version: number, maxZones: number): Uint8Array => {
  const bytes = new Uint8Array(100 + maxpLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "maxp");
  view.setUint32(36, 100);
  view.setUint32(40, maxpLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  view.setUint32(100, version);
  if (maxpLength >= 6) view.setUint16(104, 1);
  if (maxpLength >= 16) view.setUint16(114, maxZones);
  return bytes;
};

describe('scanner sfnt maxp maxZones (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when a version 1.0 maxp table declares one or two zones", () => {
    expect(wellFormedImage("a.ttf", font(32, 0x00010000, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 0x00010000, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(6, 0x00005000, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 0x00010000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, 0x00010000, 3))).toBeNull();
  });
});
