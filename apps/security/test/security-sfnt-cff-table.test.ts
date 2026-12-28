// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (cffLength: number, major: number, minor: number): Uint8Array => {
  const bytes = new Uint8Array(100 + cffLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x4f54544f);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "CFF ");
  view.setUint32(36, 100);
  view.setUint32(40, cffLength);
  if (cffLength >= 1) bytes[100] = major;
  if (cffLength >= 2) bytes[101] = minor;
  if (cffLength >= 4) bytes.set([4, 1], 102);
  return bytes;
};

describe('scanner sfnt CFF table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its CFF table carries the version 1.0 header", () => {
    expect(wellFormedImage("a.otf", font(4, 1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(16, 1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(4, 2, 0))).toBeNull();
    expect(wellFormedImage("a.otf", font(4, 1, 1))).toBeNull();
    expect(wellFormedImage("a.otf", font(3, 1, 0))).toBeNull();
    expect(wellFormedImage("a.otf", font(0, 1, 0))).toBeNull();
  });
});
