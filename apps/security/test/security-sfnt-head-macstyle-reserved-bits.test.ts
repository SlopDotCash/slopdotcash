// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The sfnt `head` table carries `macStyle` as a uint16 at head+44: bits 0-6
// are the defined style flags (bold, italic, underline, outline, shadow,
// condensed, extended) and bits 7-15 are reserved and must be set to 0.
const font = (macStyle: number): Uint8Array => {
  const bytes = new Uint8Array(84);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000); // sfntVersion
  view.setUint16(4, 1); // numTables
  bytes.set([0x68, 0x65, 0x61, 0x64], 12); // "head"
  view.setUint32(20, 28); // head offset
  view.setUint32(24, 54); // head length
  view.setUint16(28 + 44, macStyle);
  return bytes;
};

describe('scanner sfnt head macStyle (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its head macStyle reserved bits are zero", () => {
    expect(wellFormedImage("a.ttf", font(0x0000))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(0x0001))).toBe("sfnt"); // bold
    expect(wellFormedImage("a.otf", font(0x007f))).toBe("sfnt"); // all defined bits
    expect(wellFormedImage("a.ttf", font(0x0080))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0x8000))).toBeNull();
    expect(wellFormedImage("a.ttf", font(0xffff))).toBeNull();
  });
});
