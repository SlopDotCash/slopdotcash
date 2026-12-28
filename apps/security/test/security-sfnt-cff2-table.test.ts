// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (cff2Length: number, major: number, minor: number): Uint8Array => {
  const bytes = new Uint8Array(100 + cff2Length);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x4f54544f);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "CFF2");
  view.setUint32(36, 100);
  view.setUint32(40, cff2Length);
  if (cff2Length >= 1) bytes[100] = major;
  if (cff2Length >= 2) bytes[101] = minor;
  if (cff2Length >= 5) bytes.set([5, 0, 0], 102);
  return bytes;
};

describe('scanner sfnt CFF2 table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its CFF2 table carries the version 2.0 header", () => {
    expect(wellFormedImage("a.otf", font(5, 2, 0))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(16, 2, 0))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(5, 1, 0))).toBeNull();
    expect(wellFormedImage("a.otf", font(5, 2, 1))).toBeNull();
    expect(wellFormedImage("a.otf", font(4, 2, 0))).toBeNull();
    expect(wellFormedImage("a.otf", font(0, 2, 0))).toBeNull();
  });
});
