// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (cbdtLength: number, version: number): Uint8Array => {
  const bytes = new Uint8Array(100 + cbdtLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "CBDT");
  view.setUint32(36, 100);
  view.setUint32(40, cbdtLength);
  if (cbdtLength >= 4) view.setUint32(100, version);
  return bytes;
};

describe('scanner sfnt CBDT table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its CBDT table carries the version 3.0 header", () => {
    expect(wellFormedImage("a.ttf", font(4, 0x00030000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0x00030000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4, 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0x00000000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4, 0x00030001))).toBeNull();
    expect(wellFormedImage("a.ttf", font(3, 0x00030000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00030000))).toBeNull();
    // A duplicate CBDT entry (malformed first table, well-formed last) is
    // refused by tablesEnd's duplicate-tag check, not hidden by findLast.
    const dup = new Uint8Array(80);
    const dupView = new DataView(dup.buffer);
    const dupTag = (offset: number, text: string) => dup.set(new TextEncoder().encode(text), offset);
    dupView.setUint32(0, 0x00010000);
    dupView.setUint16(4, 3);
    dupTag(12, "head"); dupView.setUint32(20, 68); dupView.setUint32(24, 12);
    dupTag(28, "CBDT"); dupView.setUint32(36, 60); dupView.setUint32(40, 4);
    dupTag(44, "CBDT"); dupView.setUint32(52, 64); dupView.setUint32(56, 4);
    dupView.setUint32(60, 0x00020000);
    dupView.setUint32(64, 0x00030000);
    expect(wellFormedImage("a.ttf", dup)).toBeNull();
  });
});
