// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a Graphite Feat table at 56
// whose declared length and version word are given. The Graphite Feat header
// is version (Fixed, 0x00010000 before Graphite 3.0 or 0x00020000 from 3.0),
// numFeat (uint16), a reserved uint16 and a reserved uint32, so a real Feat
// table is at least 12 bytes. This is distinct from the AAT "feat" table.
const font = (featLength: number, version: number): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(featLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "Feat");
  view.setUint32(36, 56);
  view.setUint32(40, featLength);
  if (featLength >= 4) view.setUint32(56, version);
  return bytes;
};

// Two Feat entries: a valid first table, then a second Feat carrying the
// given version. Every Feat entry must be validated, not just one of them.
const fontDupFeat = (secondVersion: number): Uint8Array => {
  const bytes = new Uint8Array(96);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 3);
  tag(12, "head");
  view.setUint32(20, 60);
  view.setUint32(24, 12);
  tag(28, "Feat");
  view.setUint32(36, 72);
  view.setUint32(40, 12);
  tag(44, "Feat");
  view.setUint32(52, 84);
  view.setUint32(56, 12);
  view.setUint32(72, 0x00010000);
  view.setUint32(84, secondVersion);
  return bytes;
};

describe('scanner sfnt Graphite Feat table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its Feat table carries a real Graphite version and header", () => {
    expect(wellFormedImage("a.ttf", font(12, 0x00010000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0x00020000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(12, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 0x00030000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 0x00010001))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, 0x00010000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00010000))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupFeat(0x00030000))).toBeNull();
    expect(wellFormedImage("a.ttf", fontDupFeat(0x00010000))).toBeNull();
  });
});
