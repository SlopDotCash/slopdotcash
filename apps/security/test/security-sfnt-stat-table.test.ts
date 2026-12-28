// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (statLength: number, major: number, minor: number): Uint8Array => {
  const bytes = new Uint8Array(100 + statLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "STAT");
  view.setUint32(36, 100);
  view.setUint32(40, statLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (statLength >= 2) view.setUint16(100, major);
  if (statLength >= 4) view.setUint16(102, minor);
  return bytes;
};

const duplicateFont = (tagName: string, first: readonly [number, number, number], second: readonly [number, number, number]): Uint8Array => {
  const bytes = new Uint8Array(240);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 3);
  tag(12, "head");
  view.setUint32(20, 100);
  view.setUint32(24, 54);
  tag(28, tagName);
  view.setUint32(36, 160);
  view.setUint32(40, first[0]);
  tag(44, tagName);
  view.setUint32(52, 200);
  view.setUint32(56, second[0]);
  view.setUint32(100, 0x00010000);
  view.setUint32(112, 0x5f0f3cf5);
  view.setUint16(118, 1000);
  view.setUint16(160, first[1]);
  view.setUint16(162, first[2]);
  view.setUint16(200, second[1]);
  view.setUint16(202, second[2]);
  return bytes;
};

describe('scanner sfnt STAT table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its STAT table names a defined 1.0-1.2 version at full header length", () => {
    expect(wellFormedImage("a.ttf", font(18, 1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 1, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 1, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 1, 3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(19, 1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(17, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", duplicateFont("STAT", [18, 1, 0], [18, 2, 0]))).toBeNull();
    expect(wellFormedImage("a.ttf", duplicateFont("STAT", [18, 1, 0], [18, 1, 0]))).toBeNull();
  });
});
