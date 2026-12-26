// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const font = (tag = "head", magic = 0x5f0f3cf5, headLength = 54): Uint8Array => {
  const bytes = new Uint8Array(28 + headLength);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, 1);
  bytes.set(new TextEncoder().encode(tag), 12);
  view.setUint32(20, 28);
  view.setUint32(24, headLength);
  view.setUint32(28, 0x00010000);
  if (headLength >= 16) view.setUint32(40, magic);
  return bytes;
};

describe('scanner SFNT head magic (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its head table carries the magic number", () => {
    expect(wellFormedImage("a.ttf", font())).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font("head", 0xdeadbeef))).toBeNull();
    expect(wellFormedImage("a.ttf", font("head", 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font("head", 0x5f0f3cf5, 12))).toBeNull();
    expect(wellFormedImage("a.otf", font("bhed"))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font("bhed", 0))).toBeNull();
  });
});
