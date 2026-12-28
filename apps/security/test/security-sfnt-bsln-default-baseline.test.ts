// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal sfnt: a 12-byte head table at 44, plus a bsln table at 56 whose
// length, version, format, defaultBaseline, and lookup format are given.
// The bsln header is version (Fixed 1.0), format (uint16, 0-3), and
// defaultBaseline (uint16, 0-31: one of the 32 baseline values). Formats
// 0/1 carry 32 int16 deltas (72 bytes before any lookup table); formats
// 2/3 carry a standard glyph plus 32 control points (74 bytes). Formats
// 1 and 3 then carry a lookup table naming a known lookup format.
const font = (bsln?: { length: number; version?: number; format?: number; defaultBaseline?: number; lookup?: number }): Uint8Array => {
  const count = bsln === undefined ? 1 : 2;
  const directoryEnd = 12 + 16 * count;
  const headOffset = directoryEnd;
  const bslnOffset = headOffset + 12;
  const total = bsln === undefined ? headOffset + 12 : bslnOffset + Math.ceil(bsln.length / 4) * 4;
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, count);
  tag(12, "head");
  view.setUint32(20, headOffset);
  view.setUint32(24, 12);
  if (bsln !== undefined) {
    tag(28, "bsln");
    view.setUint32(36, bslnOffset);
    view.setUint32(40, bsln.length);
    if (bsln.length >= 4) view.setUint32(bslnOffset, bsln.version ?? 0x00010000);
    if (bsln.length >= 6) view.setUint16(bslnOffset + 4, bsln.format ?? 0);
    if (bsln.length >= 8) view.setUint16(bslnOffset + 6, bsln.defaultBaseline ?? 0);
    const lookupAt = (bsln.format ?? 0) === 1 ? 72 : (bsln.format ?? 0) === 3 ? 74 : 0;
    if (lookupAt !== 0 && bsln.length >= lookupAt + 2) view.setUint16(bslnOffset + lookupAt, bsln.lookup ?? 0);
  }
  return bytes;
};

describe('scanner sfnt bsln table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its bsln table names a real default baseline", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 72 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 72, defaultBaseline: 31 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 74, format: 1, defaultBaseline: 2, lookup: 4 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 74, format: 2, defaultBaseline: 3 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 76, format: 3, defaultBaseline: 4, lookup: 10 }))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font({ length: 72, defaultBaseline: 32 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 72, defaultBaseline: 0xffff }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 74, format: 1, defaultBaseline: 32 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 72, format: 1 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 74, format: 3 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 74, format: 1, lookup: 1 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 76, format: 3, lookup: 12 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 72, format: 4 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 71 }))).toBeNull();
    expect(wellFormedImage("a.ttf", font({ length: 72, version: 0x00020000 }))).toBeNull();
  });
});
