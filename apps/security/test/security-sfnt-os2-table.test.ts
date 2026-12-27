// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (os2Length: number, os2Version: number): Uint8Array => {
  const bytes = new Uint8Array(100 + os2Length);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "OS/2");
  view.setUint32(36, 100);
  view.setUint32(40, os2Length);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  if (os2Length >= 2) view.setUint16(100, os2Version);
  return bytes;
};

describe('scanner sfnt OS/2 table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its OS/2 table names a defined version at that version's full length", () => {
    expect(wellFormedImage("a.ttf", font(96, 4))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(68, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(100, 5))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(100, 6))).toBeNull();
    expect(wellFormedImage("a.ttf", font(95, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(68, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(67, 0))).toBeNull();
  });
});
