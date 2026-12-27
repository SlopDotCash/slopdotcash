// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (cmapLength: number, cmapVersion: number, numTables: number, recordOffset = 12): Uint8Array => {
  const bytes = new Uint8Array(100 + cmapLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "cmap");
  view.setUint32(36, 100);
  view.setUint32(40, cmapLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  view.setUint16(100, cmapVersion);
  if (cmapLength >= 4) view.setUint16(102, numTables);
  if (cmapLength >= 12) {
    view.setUint16(104, 3);
    view.setUint16(106, 1);
    view.setUint32(108, recordOffset);
  }
  if (cmapLength >= 28) {
    view.setUint16(112, 4);
    view.setUint16(114, 16);
    view.setUint16(118, 2);
  }
  return bytes;
};

describe('scanner sfnt cmap table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its cmap table has the version 0 header naming its encoding records", () => {
    expect(wellFormedImage("a.ttf", font(28, 0, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(28, 1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, 0, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, 0, 1, 0xffffff))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, 0, 1, 27))).toBeNull();
  });
});
