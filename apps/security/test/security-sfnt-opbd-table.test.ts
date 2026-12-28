// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (opbdLength: number, version: number, format: number, lookupFormat: number): Uint8Array => {
  const bytes = new Uint8Array(100 + opbdLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "opbd");
  view.setUint32(36, 100);
  view.setUint32(40, opbdLength);
  if (opbdLength >= 4) view.setUint32(100, version);
  if (opbdLength >= 6) view.setUint16(104, format);
  if (opbdLength >= 8) view.setUint16(106, lookupFormat);
  return bytes;
};

describe('scanner sfnt opbd table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its opbd table is version 1.0 with format 0 or 1 and a real lookup table", () => {
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 0, 6))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 0x00010000, 1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(8, 0x00020000, 0, 6))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 2, 6))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(8, 0x00010000, 0, 12))).toBeNull();
    expect(wellFormedImage("a.ttf", font(6, 0x00010000, 0, 6))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 0x00010000, 0, 6))).toBeNull();
  });
});
