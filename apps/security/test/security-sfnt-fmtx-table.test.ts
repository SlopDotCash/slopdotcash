// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (fmtxLength: number, version: number): Uint8Array => {
  const bytes = new Uint8Array(100 + fmtxLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "fmtx");
  view.setUint32(36, 100);
  view.setUint32(40, fmtxLength);
  if (fmtxLength >= 4) view.setUint32(100, version);
  if (fmtxLength >= 8) view.setUint32(104, 1);
  return bytes;
};

const dupFont = (firstLength: number, firstVersion: number, secondLength: number, secondVersion: number): Uint8Array => {
  const secondOffset = 100 + Math.ceil(firstLength / 4) * 4;
  const bytes = new Uint8Array(secondOffset + secondLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 3);
  tag(12, "head");
  view.setUint32(20, 60);
  view.setUint32(24, 40);
  tag(28, "fmtx");
  view.setUint32(36, 100);
  view.setUint32(40, firstLength);
  tag(44, "fmtx");
  view.setUint32(52, secondOffset);
  view.setUint32(56, secondLength);
  if (firstLength >= 4) view.setUint32(100, firstVersion);
  if (secondLength >= 4) view.setUint32(secondOffset, secondVersion);
  return bytes;
};

describe('scanner sfnt fmtx table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its fmtx table is the fixed 16-byte version 2.0 record", () => {
    expect(wellFormedImage("a.ttf", font(16, 0x00020000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0x00010000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 0x00030000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(20, 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00020000))).toBeNull();
    // Duplicate fmtx entries are refused: no copy may hide behind a valid first one.
    expect(wellFormedImage("a.ttf", dupFont(16, 0x00020000, 16, 0x00010000))).toBeNull();
    expect(wellFormedImage("a.ttf", dupFont(16, 0x00010000, 16, 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", dupFont(16, 0x00020000, 12, 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", dupFont(16, 0x00020000, 16, 0x00020000))).toBeNull();
  });
});
