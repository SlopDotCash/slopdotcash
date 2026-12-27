// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The sfnt `head` table carries flags as a uint16 at head+16. OpenType
// defines bits 0-4 and 11-14; bits 5-10 are unused and bit 15 is reserved,
// and both must be set to 0.
const font = (flags: number): Uint8Array => {
  const bytes = new Uint8Array(84);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000); // sfntVersion
  view.setUint16(4, 1); // numTables
  bytes.set([0x68, 0x65, 0x61, 0x64], 12); // "head"
  view.setUint32(20, 28); // head offset
  view.setUint32(24, 54); // head length
  view.setUint16(28 + 16, flags);
  return bytes;
};

describe('scanner sfnt head flags (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its head flags set no unused or reserved bit", () => {
    expect(wellFormedImage("a.ttf", font(0x0000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x001f))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(0x7800))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x781f))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x0020))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x0400))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x8000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x87e0))).toBeNull();
  });
});
