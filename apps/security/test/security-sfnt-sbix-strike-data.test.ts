// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (mutate: ((view: DataView, sbix: number) => void) | null, sbixLength = 24): Uint8Array => {
  const bytes = new Uint8Array(mutate === null ? 56 : 56 + Math.ceil(sbixLength / 4) * 4);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, mutate === null ? 1 : 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  if (mutate === null) return bytes;
  tag(28, "sbix");
  view.setUint32(36, 56);
  view.setUint32(40, sbixLength);
  const sbix = 56;
  if (sbixLength >= 8) {
    view.setUint16(sbix, 1);
    view.setUint16(sbix + 2, 1);
    view.setUint32(sbix + 4, 1);
  }
  if (sbixLength >= 12) view.setUint32(sbix + 8, 12);
  if (sbixLength >= 16) {
    view.setUint16(sbix + 12, 128);
    view.setUint16(sbix + 14, 72);
  }
  if (sbixLength >= 24) {
    view.setUint32(sbix + 16, 8);
    view.setUint32(sbix + 20, 8);
  }
  mutate(view, sbix);
  return bytes;
};

const set16 =
  (at: number, value: number) =>
  (view: DataView, sbix: number): void =>
    view.setUint16(sbix + at, value);
const set32 =
  (at: number, value: number) =>
  (view: DataView, sbix: number): void =>
    view.setUint32(sbix + at, value);
const twoStrikes = (view: DataView, sbix: number): void => {
  view.setUint32(sbix + 4, 2);
  view.setUint32(sbix + 8, 16);
  view.setUint32(sbix + 12, 24);
  view.setUint16(sbix + 16, 64);
  view.setUint16(sbix + 18, 72);
  view.setUint16(sbix + 24, 128);
  view.setUint16(sbix + 26, 72);
};

describe('scanner sfnt sbix strike data (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every sbix strike offset names strike data inside the table", () => {
    expect(wellFormedImage("a.ttf", font(null))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(() => {}))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(set16(2, 0)))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(twoStrikes, 32))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(() => {}, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(0, 2)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(2, 3)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set32(4, 0)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set32(4, 5)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set32(8, 8)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set32(8, 100)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set32(8, 22)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(12, 0)))).toBeNull();
    expect(wellFormedImage("a.ttf", font(set16(14, 0)))).toBeNull();
  });
});
