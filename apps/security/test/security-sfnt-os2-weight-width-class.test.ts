// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (weight: number, width: number, os2Length = 96, version = 4): Uint8Array => {
  const bytes = new Uint8Array(56 + os2Length);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 12);
  tag(28, "OS/2");
  view.setUint32(36, 56);
  view.setUint32(40, os2Length);
  view.setUint16(56, version);
  if (os2Length >= 6) view.setUint16(56 + 4, weight);
  if (os2Length >= 8) view.setUint16(56 + 6, width);
  return bytes;
};

describe('scanner sfnt OS/2 weight/width class (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its OS/2 weight class is 1-1000 and width class is 1-9", () => {
    expect(wellFormedImage("a.ttf", font(400, 5))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(1, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(1000, 9))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(400, 5, 68, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(400, 5, 78, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(400, 5, 100, 5))).toBe("sfnt");
    // Truncated for its version, however plausible the class bytes.
    expect(wellFormedImage("a.ttf", font(400, 5, 8))).toBeNull();
    expect(wellFormedImage("a.ttf", font(400, 5, 67, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(400, 5, 95, 4))).toBeNull();
    expect(wellFormedImage("a.ttf", font(400, 5, 96, 6))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 5))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1001, 5))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0xffff, 5))).toBeNull();
    expect(wellFormedImage("a.ttf", font(400, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(400, 10))).toBeNull();
    expect(wellFormedImage("a.ttf", font(400, 5, 7))).toBeNull();
  });
});
