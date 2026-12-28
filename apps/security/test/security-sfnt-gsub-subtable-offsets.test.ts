
// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// GSUB: major/minor version (1.0 or 1.1), then Offset16 script, feature and
// lookup list offsets; 1.1 adds an Offset32 feature-variations offset that may
// be NULL. Each list opens with a uint16 count, so an offset needs 2 bytes.
const font = (gsubLength: number, setup?: (view: DataView, offset: number) => void): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(gsubLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "GSUB");
  view.setUint32(36, 56);
  view.setUint32(40, gsubLength);
  if (gsubLength >= 2) view.setUint16(56, 1);
  setup?.(view, 56);
  return bytes;
};

const lists = (view: DataView, offset: number, script: number, feature: number, lookup: number) => {
  view.setUint16(offset + 4, script);
  view.setUint16(offset + 6, feature);
  view.setUint16(offset + 8, lookup);
};

describe('scanner sfnt GSUB subtable offsets (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every GSUB list offset lands inside the table", () => {
    expect(wellFormedImage("a.ttf", font(16, (view, offset) => lists(view, offset, 10, 12, 14)))).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        font(20, (view, offset) => {
          view.setUint16(offset + 2, 1);
          lists(view, offset, 14, 16, 18);
        }),
      ),
    ).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        font(28, (view, offset) => {
          view.setUint16(offset + 2, 1);
          lists(view, offset, 14, 16, 18);
          view.setUint32(offset + 10, 20);
        }),
      ),
    ).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        font(24, (view, offset) => {
          lists(view, offset, 10, 18, 20);
          view.setUint16(offset + 10, 1);
        }),
      ),
    ).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        font(16, (view, offset) => {
          lists(view, offset, 10, 12, 14);
          view.setUint16(offset + 14, 0xffff);
        }),
      ),
    ).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        font(16, (view, offset) => {
          lists(view, offset, 10, 12, 14);
          view.setUint16(offset + 10, 1);
        }),
      ),
    ).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        font(16, (view, offset) => {
          lists(view, offset, 10, 12, 14);
          view.setUint16(offset + 12, 1);
        }),
      ),
    ).toBeNull();
    expect(wellFormedImage("a.ttf", font(8))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, (view, offset) => view.setUint16(offset, 2)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, (view, offset) => view.setUint16(offset + 2, 2)))).toBeNull();
    // NULL list offsets declare empty lists in real fonts.
    expect(wellFormedImage("a.ttf", font(16, (view, offset) => lists(view, offset, 0, 12, 14)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, (view, offset) => lists(view, offset, 10, 0, 14)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, (view, offset) => lists(view, offset, 10, 12, 0)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(10, (view, offset) => lists(view, offset, 0, 0, 0)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, (view, offset) => lists(view, offset, 10, 8, 14)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, (view, offset) => lists(view, offset, 10, 12, 16)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, (view, offset) => lists(view, offset, 10, 12, 15)))).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        font(12, (view, offset) => {
          view.setUint16(offset + 2, 1);
          lists(view, offset, 10, 10, 10);
        }),
      ),
    ).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        font(20, (view, offset) => {
          view.setUint16(offset + 2, 1);
          lists(view, offset, 14, 16, 18);
          view.setUint32(offset + 10, 20);
        }),
      ),
    ).toBeNull();
  });
});
