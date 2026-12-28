// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (mutate: ((view: DataView, vdmx: number) => void) | null, vdmxLength = 28): Uint8Array => {
  const bytes = new Uint8Array(mutate === null ? 56 : 56 + Math.ceil(vdmxLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, mutate === null ? 1 : 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  if (mutate === null) return bytes;
  tag(28, "VDMX");
  view.setUint32(36, 56);
  view.setUint32(40, vdmxLength);
  const vdmx = 56;
  if (vdmxLength >= 6) {
    view.setUint16(vdmx, 1);
    view.setUint16(vdmx + 2, 1);
    view.setUint16(vdmx + 4, 1);
  }
  if (vdmxLength >= 10) {
    view.setUint8(vdmx + 7, 1);
    view.setUint8(vdmx + 9, 1);
  }
  if (vdmxLength >= 12) view.setUint16(vdmx + 10, 12);
  if (vdmxLength >= 16) {
    view.setUint16(vdmx + 12, 2);
    view.setUint8(vdmx + 14, 10);
    view.setUint8(vdmx + 15, 11);
  }
  if (vdmxLength >= 22) {
    view.setUint16(vdmx + 16, 10);
    view.setInt16(vdmx + 18, 8);
    view.setInt16(vdmx + 20, -2);
  }
  if (vdmxLength >= 28) {
    view.setUint16(vdmx + 22, 11);
    view.setInt16(vdmx + 24, 9);
    view.setInt16(vdmx + 26, -3);
  }
  mutate(view, vdmx);
  return bytes;
};

const twoRatios =
  (groups: number) =>
  (view: DataView, vdmx: number): void => {
    view.setUint16(vdmx + 2, groups);
    view.setUint16(vdmx + 4, 2);
    view.setUint8(vdmx + 11, 1);
    view.setUint8(vdmx + 13, 1);
    view.setUint16(vdmx + 14, 18);
    view.setUint16(vdmx + 16, 34);
    for (const group of [18, 34]) {
      view.setUint16(vdmx + group, 2);
      view.setUint8(vdmx + group + 2, 10);
      view.setUint8(vdmx + group + 3, 11);
      view.setUint16(vdmx + group + 4, 10);
      view.setUint16(vdmx + group + 10, 11);
    }
  };

const set16 =
  (at: number, value: number) =>
  (view: DataView, vdmx: number): void =>
    view.setUint16(vdmx + at, value);

describe('scanner sfnt VDMX group records (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every VDMX ratio offset names a group whose records fit inside the table", () => {
    expect(wellFormedImage("a.ttf", font(null))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(() => {}))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(set16(0, 0)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(twoRatios(2), 50))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(() => {}, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(0, 2)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(2, 0)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(4, 0)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(4, 5)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(10, 6)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(10, 100)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(10, 26)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(12, 0)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(12, 5)))).toBeNull();
    expect(wellFormedImage("a.ttf", font((view, vdmx) => view.setUint8(vdmx + 14, 12)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(twoRatios(1), 50))).toBeNull();
  });
});
