
// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// mort: version (uint32, 1.0) + nChains (uint32); each chain holds
// defaultFlags, chainLength, nFeatureEntries, nSubtables, 12-byte feature
// entries, then subtables whose uint16 length covers their 8-byte header.
const font = (mortLength: number, setup?: (view: DataView, offset: number) => void): Uint8Array => {
  const bytes = new Uint8Array(56 + Math.ceil(mortLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "mort");
  view.setUint32(36, 56);
  view.setUint32(40, mortLength);
  if (mortLength >= 4) view.setUint32(56, 0x00010000);
  setup?.(view, 56);
  return bytes;
};

const chain = (
  mortLength: number,
  chainLength: number,
  features: number,
  subtables: number,
  inner?: (view: DataView, offset: number) => void,
): Uint8Array =>
  font(mortLength, (view, offset) => {
    view.setUint32(offset + 4, 1);
    view.setUint32(offset + 12, chainLength);
    view.setUint16(offset + 16, features);
    view.setUint16(offset + 18, subtables);
    inner?.(view, offset);
  });

describe('scanner sfnt mort chain subtables (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every mort chain and subtable it declares fits inside the table", () => {
    expect(wellFormedImage("a.ttf", font(8))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", chain(20, 12, 0, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", chain(44, 36, 1, 1, (view, offset) => view.setUint16(offset + 32, 8)))).toBe("sfnt");
    expect(
      wellFormedImage(
        "a.ttf",
        chain(36, 28, 0, 2, (view, offset) => {
          view.setUint16(offset + 20, 8);
          view.setUint16(offset + 28, 8);
        }),
      ),
    ).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, (view, offset) => view.setUint32(offset, 0x00020000)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, (view, offset) => view.setUint32(offset + 4, 1)))).toBeNull();
    expect(wellFormedImage("a.ttf", chain(20, 0, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", chain(20, 16, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", chain(20, 12, 1, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", chain(20, 12, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", chain(28, 20, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", chain(28, 20, 0, 1, (view, offset) => view.setUint16(offset + 20, 7)))).toBeNull();
    expect(wellFormedImage("a.ttf", chain(28, 20, 0, 1, (view, offset) => view.setUint16(offset + 20, 9)))).toBeNull();
    expect(
      wellFormedImage(
        "a.ttf",
        chain(36, 28, 0, 2, (view, offset) => {
          view.setUint16(offset + 20, 8);
          view.setUint16(offset + 28, 9);
        }),
      ),
    ).toBeNull();
  });
});
