// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (ltagLength: number, version: number, numTags: number): Uint8Array => {
  const bytes = new Uint8Array(100 + ltagLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "ltag");
  view.setUint32(36, 100);
  view.setUint32(40, ltagLength);
  if (ltagLength >= 4) view.setUint32(100, version);
  if (ltagLength >= 12) view.setUint32(108, numTags);
  return bytes;
};

const duplicateLtagFont = (firstVersion: number, firstNumTags: number, secondVersion: number, secondNumTags: number): Uint8Array => {
  const bytes = new Uint8Array(96);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 3);
  tag(12, "head");
  view.setUint32(20, 60);
  view.setUint32(24, 12);
  tag(28, "ltag");
  view.setUint32(36, 72);
  view.setUint32(40, 12);
  tag(44, "ltag");
  view.setUint32(52, 84);
  view.setUint32(56, 12);
  view.setUint32(72, firstVersion);
  view.setUint32(80, firstNumTags);
  view.setUint32(84, secondVersion);
  view.setUint32(92, secondNumTags);
  return bytes;
};

describe('scanner sfnt ltag table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its ltag table is version 1 with room for every tag record", () => {
    expect(wellFormedImage("a.ttf", font(12, 1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(20, 1, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 1, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 1, 0))).toBeNull();
    // Duplicate directory tags are refused outright (tablesEnd), so a
    // malformed first ltag cannot hide behind a valid second one.
    expect(wellFormedImage("a.ttf", duplicateLtagFont(2, 0, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", duplicateLtagFont(1, 1, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", duplicateLtagFont(1, 0, 2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", duplicateLtagFont(1, 0, 1, 0))).toBeNull();
  });
});
