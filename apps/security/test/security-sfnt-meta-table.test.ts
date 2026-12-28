// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (metaLength: number, version: number, flags = 0, reserved = 0): Uint8Array => {
  const bytes = new Uint8Array(100 + metaLength);
  const view = new DataView(bytes.buffer);
  const tag = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 2);
  tag(12, "head");
  view.setUint32(20, 44);
  view.setUint32(24, 54);
  tag(28, "meta");
  view.setUint32(36, 100);
  view.setUint32(40, metaLength);
  if (metaLength >= 4) view.setUint32(100, version);
  if (metaLength >= 8) view.setUint32(104, flags);
  if (metaLength >= 12) view.setUint32(108, reserved);
  return bytes;
};

describe('scanner sfnt meta table (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a font as media only when its meta table carries the version 1 header", () => {
    expect(wellFormedImage("a.ttf", font(16, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(32, 1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(16, 2))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(16, 1, 0, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(12, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0, 1))).toBeNull();
  });
});
