// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The sfnt `head` table opens with majorVersion and minorVersion uint16s.
// OpenType fixes the head table version at 1.0: majorVersion must be 1 and
// minorVersion must be 0.
const font = (major: number, minor: number): Uint8Array => {
  const bytes = new Uint8Array(84);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000); // sfntVersion
  view.setUint16(4, 1); // numTables
  bytes.set([0x68, 0x65, 0x61, 0x64], 12); // "head"
  view.setUint32(20, 28); // head offset
  view.setUint32(24, 54); // head length
  view.setUint16(28, major); // head majorVersion
  view.setUint16(30, minor); // head minorVersion
  return bytes;
};

describe('scanner sfnt head version (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its head table version is 1.0", () => {
    expect(wellFormedImage("a.ttf", font(1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(1, 0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(2, 0))).toBeNull();
    expect(wellFormedImage("a.ttf", font(1, 1))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0xffff, 0xffff))).toBeNull();
  });
});
