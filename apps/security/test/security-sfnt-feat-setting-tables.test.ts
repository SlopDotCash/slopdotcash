// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// entries: [nSettings, settingTableOffset]
const font = (featLength: number, entries: Array<[number, number]>, version = 0x00010000, reserved = 0): Uint8Array => {
  const bytes = new Uint8Array(100 + featLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "feat");
  view.setUint32(36, 100);
  view.setUint32(40, featLength);
  if (featLength >= 4) view.setUint32(100, version);
  if (featLength >= 6) view.setUint16(104, entries.length);
  if (featLength >= 8) view.setUint16(106, reserved);
  if (featLength >= 12) view.setUint32(108, reserved);
  entries.forEach(([settings, settingTable], i) => {
    const entry = 112 + 12 * i;
    if (entry + 12 <= 100 + featLength) {
      view.setUint16(entry + 2, settings);
      view.setUint32(entry + 4, settingTable);
    }
  });
  return bytes;
};

describe('scanner sfnt feat setting tables (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when every feat feature's setting table fits inside the table", () => {
    expect(wellFormedImage("a.ttf", font(12, []))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(28, [[1, 24]]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(44, [[2, 36], [0, 0]]))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(28, [[1, 12]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, [[1, 0]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(44, [[0, 0], [1, 24]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, [[1, 24]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, [[2, 24]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(28, [[1, 100]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(44, [[1, 40], [1, 44]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, [[0, 0]]))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, [], 0x00020000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, [], 0x00010000, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(11, []))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, []))).toBeNull();
  });
});
