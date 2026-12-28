// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (ebscLength: number, version: number, numSizes: number): Uint8Array => {
  const bytes = new Uint8Array(100 + ebscLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "EBSC");
  view.setUint32(36, 100);
  view.setUint32(40, ebscLength);
  if (ebscLength >= 4) view.setUint32(100, version);
  if (ebscLength >= 8) view.setUint32(104, numSizes);
  return bytes;
};

describe('scanner sfnt EBSC table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its EBSC table is the version 2.0 header plus 28-byte scale records it declares", () => {
    expect(wellFormedImage("a.ttf", font(8, 0x00020000, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(36, 0x00020000, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(64, 0x00020000, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(36, 0x00010000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(36, 0x00000000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(35, 0x00020000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(37, 0x00020000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00020000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0x00020000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00020000, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00020000, 0xffffffff))).toBeNull();
    // A duplicate EBSC entry (malformed first table, well-formed last) is
    // refused by tablesEnd's duplicate-tag check, not hidden by findLast.
    const dup = new Uint8Array(88);
    const dupView = new DataView(dup.buffer);
    const dupTag = (offset: number, text: string) => dup.set(new TextEncoder().encode(text), offset);
    dupView.setUint32(0, 0x00010000);
    dupView.setUint16(4, 3);
    dupTag(12, "head"); dupView.setUint32(20, 76); dupView.setUint32(24, 12);
    dupTag(28, "EBSC"); dupView.setUint32(36, 60); dupView.setUint32(40, 8);
    dupTag(44, "EBSC"); dupView.setUint32(52, 68); dupView.setUint32(56, 8);
    dupView.setUint32(68, 0x00020000); dupView.setUint32(72, 0);
    expect(wellFormedImage("a.ttf", dup)).toBeNull();
    // An EBSC table extending past EOF is refused by tablesEnd's bound.
    const pastEof = font(8, 0x00020000, 0).slice(0, 104);
    expect(wellFormedImage("a.ttf", pastEof)).toBeNull();
  });
});
