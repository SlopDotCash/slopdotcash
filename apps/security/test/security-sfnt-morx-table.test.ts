// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (morxLength: number, version: number, unused: number, chains: number): Uint8Array => {
  const bytes = new Uint8Array(100 + morxLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "morx");
  view.setUint32(36, 100);
  view.setUint32(40, morxLength);
  if (morxLength >= 2) view.setUint16(100, version);
  if (morxLength >= 4) view.setUint16(102, unused);
  if (morxLength >= 8) view.setUint32(104, chains);
  return bytes;
};

describe('scanner sfnt morx table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its morx table is version 2 or 3 with room for every chain header it declares", () => {
    expect(wellFormedImage("a.ttf", font(24, 2, 0, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(40, 3, 0, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(24, 1, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 4, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 2, 1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 2, 0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(23, 2, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(24, 2, 0, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 2, 0, 1))).toBeNull();
  });
});
