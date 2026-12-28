// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (postLength: number, postVersion: number): Uint8Array => {
  const bytes = new Uint8Array(100 + postLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "post");
  view.setUint32(36, 100);
  view.setUint32(40, postLength);
  view.setUint32(44, 0x00010000);
  view.setUint32(56, 0x5f0f3cf5);
  view.setUint16(62, 1000);
  view.setUint32(100, postVersion);
  view.setInt16(108, -100);
  view.setInt16(110, 50);
  return bytes;
};

describe('scanner sfnt post table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its post table has the 32-byte header of a defined format version", () => {
    expect(wellFormedImage("a.ttf", font(32, 0x00030000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 0x00025000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(28, 0x00030000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, 0x00050000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32, 0x00015000))).toBeNull();
  });
});
