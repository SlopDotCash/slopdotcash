
// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// merg: version (uint16, 0), mergeClassCount, mergeDataOffset, classDefCount,
// offsetToClassDefs (uint16 each); the class-def offset array holds uint16
// offsets to class definition tables (format 1 or 2) inside the table.
const font = (mergLength: number, setup?: (view: DataView, offset: number) => void): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(mergLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "merg");
  view.setUint32(36, 56);
  view.setUint32(40, mergLength);
  setup?.(view, 56);
  return bytes;
};

const merg = (
  mergLength: number,
  mergeClasses: number,
  mergeData: number,
  classDefs: number,
  arrayAt: number,
  inner?: (view: DataView, offset: number) => void,
): Uint8Array =>
  font(mergLength, (view, offset) => {
    view.setUint16(offset + 2, mergeClasses);
    view.setUint16(offset + 4, mergeData);
    view.setUint16(offset + 6, classDefs);
    view.setUint16(offset + 8, arrayAt);
    inner?.(view, offset);
  });

describe('scanner sfnt merg class def offsets (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every merg class definition it declares fits inside the table", () => {
    expect(wellFormedImage("a.ttf", merg(10, 0, 0, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", merg(14, 2, 10, 0, 0))).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        merg(18, 0, 0, 1, 10, (view, offset) => {
          view.setUint16(offset + 10, 12);
          view.setUint16(offset + 12, 1);
        }),
      ),
    ).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        merg(18, 0, 0, 2, 10, (view, offset) => {
          view.setUint16(offset + 12, 14);
          view.setUint16(offset + 14, 2);
        }),
      ),
    ).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8))).toBeNull();
    expect(wellFormedImage("a.ttf", font(10, (view, offset) => view.setUint16(offset, 1)))).toBeNull();
    expect(wellFormedImage("a.ttf", merg(14, 3, 10, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", merg(12, 0, 0, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", merg(12, 0, 0, 1, 8))).toBeNull();
    expect(wellFormedImage("a.ttf", merg(12, 0, 0, 2, 10))).toBeNull();
    expect(wellFormedImage("a.ttf", merg(14, 0, 0, 1, 10, (view, offset) => view.setUint16(offset + 10, 8)))).toBeNull();
    expect(wellFormedImage("a.ttf", merg(14, 0, 0, 1, 10, (view, offset) => view.setUint16(offset + 10, 14)))).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        merg(16, 0, 0, 1, 10, (view, offset) => {
          view.setUint16(offset + 10, 12);
          view.setUint16(offset + 12, 3);
        }),
      ),
    ).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        merg(18, 0, 0, 2, 10, (view, offset) => {
          view.setUint16(offset + 10, 14);
          view.setUint16(offset + 12, 18);
          view.setUint16(offset + 14, 1);
        }),
      ),
    ).toBeNull();
    // A class definition whose body runs past the table is truncated even
    // when its format word fits: format 1 needs 6 + 2 * glyphCount bytes,
    // format 2 needs 4 + 6 * classRangeCount.
    expect(
      wellFormedImage(
        "a.ttf",
        merg(16, 0, 0, 1, 10, (view, offset) => {
          view.setUint16(offset + 10, 12);
          view.setUint16(offset + 12, 1);
        }),
      ),
    ).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        merg(18, 0, 0, 1, 10, (view, offset) => {
          view.setUint16(offset + 10, 12);
          view.setUint16(offset + 12, 1);
          view.setUint16(offset + 16, 1);
        }),
      ),
    ).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        merg(18, 0, 0, 2, 10, (view, offset) => {
          view.setUint16(offset + 12, 14);
          view.setUint16(offset + 14, 2);
          view.setUint16(offset + 16, 1);
        }),
      ),
    ).toBeNull();
  });
});
