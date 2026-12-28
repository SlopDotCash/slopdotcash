// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const pfed = (version: number, offsets: Array<number>, length: number): Uint8Array => {
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  if (length >= 4) view.setUint32(0, version);
  if (length >= 8) view.setUint32(4, offsets.length);
  offsets.forEach((offset, index) => {
    if (12 + 8 * index + 4 <= length) view.setUint32(12 + 8 * index, offset);
  });
  return bytes;
};

const font = (table: Uint8Array | null): Uint8Array => {
  const count = table === null ? 1 : 2;
  const pfedAt = 100;
  const bytes = new Uint8Array(table === null ? 82 : pfedAt + table.length);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, count);
  tag(12, "head");
  view.setUint32(20, 12 + 16 * count);
  view.setUint32(24, 54);
  if (table !== null) {
    tag(28, "PfEd");
    view.setUint32(36, pfedAt);
    view.setUint32(40, table.length);
    bytes.set(table, pfedAt);
  }
  return bytes;
};

describe('scanner sfnt PfEd table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its PfEd table is a version 1.0 header whose subtable offsets land in the table", () => {
    expect(wellFormedImage("a.ttf", font(null))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [], 8)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [16], 20)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [24, 28], 32)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(pfed(0, [], 8)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(pfed(1, [], 8)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(pfed(0x00020000, [], 8)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [], 4)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [], 0)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [16], 12)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [24, 28], 20)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [0], 20)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [8], 20)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [20], 20)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [24], 20)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(pfed(0x00010000, [18], 20)))).toBeNull();
  });
});
