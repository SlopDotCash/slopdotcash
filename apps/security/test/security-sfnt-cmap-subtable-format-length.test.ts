
// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// cmap: version (uint16, 0), numTables, then 8-byte encoding records whose
// uint32 offset points at a subtable. Defined subtable formats are
// 0/2/4/6 (uint16 length at +2, 6-byte header), 8/10/12/13 (uint32 length
// at +4, 12-byte header), and 14 (uint32 length at +2, 10-byte header plus
// 11 bytes per variation-selector record).
const font = (cmapLength: number, setup?: (view: DataView, offset: number) => void): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(cmapLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "cmap");
  view.setUint32(36, 56);
  view.setUint32(40, cmapLength);
  setup?.(view, 56);
  return bytes;
};

// One encoding record pointing at `sub`, where a subtable of `format`
// declares `declared` bytes (format 14 also declares `selectors` records).
const cmap = (cmapLength: number, sub: number, format: number, declared: number, selectors = 0): Uint8Array =>
  font(cmapLength, (view, offset) => {
    view.setUint16(offset + 2, 1);
    view.setUint32(offset + 8, sub);
    if (sub + 2 <= cmapLength) view.setUint16(offset + sub, format);
    if (format === 14) {
      view.setUint32(offset + sub + 2, declared);
      view.setUint32(offset + sub + 6, selectors);
    } else if (format >= 8) view.setUint32(offset + sub + 4, declared);
    else if (sub + 4 <= cmapLength) view.setUint16(offset + sub + 2, declared);
  });

describe('scanner sfnt cmap subtable format length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every cmap subtable names a defined format whose declared length fits", () => {
    expect(wellFormedImage("a.ttf", cmap(28, 12, 4, 16))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", cmap(28, 12, 12, 16))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", cmap(22, 12, 14, 10))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", cmap(274, 12, 0, 262))).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        font(36, (view, offset) => {
          view.setUint16(offset + 2, 2);
          view.setUint32(offset + 8, 20);
          view.setUint32(offset + 16, 20);
          view.setUint16(offset + 20, 4);
          view.setUint16(offset + 22, 16);
        }),
      ),
    ).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, (view, offset) => view.setUint16(offset, 1)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(4))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(10, 12, 4, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(28, 8, 4, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(28, 28, 4, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(28, 12, 1, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(28, 12, 5, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(28, 12, 15, 16))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(28, 12, 4, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(28, 12, 4, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(28, 12, 4, 20))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(28, 12, 12, 8))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(28, 12, 12, 20))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(22, 12, 14, 9))).toBeNull();
    expect(wellFormedImage("a.ttf", cmap(22, 12, 14, 10, 1))).toBeNull();
    // Format 14 selector records: non-zero UVS offsets must fit the declared
    // subtable with room for the uint32 count opening a UVS table.
    const uvs = (declared: number, def: number, nonDef: number): Uint8Array =>
      font(12 + declared, (view, offset) => {
        view.setUint16(offset + 2, 1);
        view.setUint32(offset + 8, 12);
        view.setUint16(offset + 12, 14);
        view.setUint32(offset + 14, declared);
        view.setUint32(offset + 18, 1);
        view.setUint32(offset + 25, def);
        view.setUint32(offset + 29, nonDef);
      });
    expect(wellFormedImage("a.ttf", uvs(21, 9999, 8888))).toBeNull();
    expect(wellFormedImage("a.ttf", uvs(25, 21, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", uvs(25, 0, 22))).toBeNull();
    expect(wellFormedImage("a.ttf", uvs(21, 0, 0))).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        font(36, (view, offset) => {
          view.setUint16(offset + 2, 2);
          view.setUint32(offset + 8, 20);
          view.setUint32(offset + 16, 36);
          view.setUint16(offset + 20, 4);
          view.setUint16(offset + 22, 16);
        }),
      ),
    ).toBeNull();
  });
});
