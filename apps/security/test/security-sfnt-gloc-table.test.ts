// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a Gloc table at 56 whose
// declared length and version word are given. The Graphite Gloc header is
// version (Fixed, 0x00010000 or 0x00010001), flags (uint16) and numAttribs
// (uint16), so a real Gloc table is at least 8 bytes.
const font = (glocLength: number, version: number): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(glocLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "Gloc");
  view.setUint32(36, 56);
  view.setUint32(40, glocLength);
  if (glocLength >= 4) view.setUint32(56, version);
  return bytes;
};

// Two Gloc entries: a valid first table, then a second Gloc carrying the
// given version. Every Gloc entry must be validated, not just the first.
const fontDupGloc = (secondVersion: number): Uint8Array => {
  const bytes = new Uint8Array(88);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 3);
  tag(12, "head");
  view.setUint32(20, 60);
  view.setUint32(24, 12);
  tag(28, "Gloc");
  view.setUint32(36, 72);
  view.setUint32(40, 8);
  tag(44, "Gloc");
  view.setUint32(52, 80);
  view.setUint32(56, 8);
  view.setUint32(72, 0x00010000);
  view.setUint32(80, secondVersion);
  return bytes;
};

describe('scanner sfnt Gloc table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its Gloc table carries a real Graphite version and header", () => {
    expect(wellFormedImage("a.ttf", font(8, 0x00010000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, 0x00010001))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00010002))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0x00010000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(7, 0x00010000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00010000))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupGloc(0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupGloc(0x00010000))).toBeNull();
  });
});
