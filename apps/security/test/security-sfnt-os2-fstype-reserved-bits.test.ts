// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (fsType: number, os2Length = 96, version = 4): Uint8Array => {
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
  if (os2Length >= 10) view.setUint16(56 + 8, fsType);
  return bytes;
};

describe('scanner sfnt OS/2 fsType reserved bits (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its OS/2 fsType sets no reserved bit and at most one embedding bit", () => {
    expect(wellFormedImage("a.ttf", font(0x0000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x0002))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x0004))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x0008))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x0308))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x0008, 10))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x0001))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x0010))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x0400))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x8000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x0006))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x000c, 96, 2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x000c, 96, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x000c, 96, 3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x0000).subarray(0, 60))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x0000, 9))).toBeNull();
  });
});
