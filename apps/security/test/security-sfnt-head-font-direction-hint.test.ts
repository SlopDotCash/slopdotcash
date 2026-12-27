// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The sfnt `head` table carries fontDirectionHint as an int16 at head+48.
// OpenType defines only five values: 0 (mixed), 1/2 (left-to-right, without
// and with neutrals) and -1/-2 (right-to-left, without and with neutrals).
const font = (directionHint: number): Uint8Array => {
  const bytes = new Uint8Array(84);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000); // sfntVersion
  view.setUint16(4, 1); // numTables
  bytes.set([0x68, 0x65, 0x61, 0x64], 12); // "head"
  view.setUint32(20, 28); // head offset
  view.setUint32(24, 54); // head length
  view.setInt16(28 + 48, directionHint);
  return bytes;
};

describe('scanner sfnt head fontDirectionHint (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an sfnt font as media only when its head fontDirectionHint is defined", () => {
    expect(wellFormedImage("a.ttf", font(0))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(1))).toBe("sfnt");
    expect(wellFormedImage("a.otf", font(2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(-1))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(-2))).toBe("sfnt");
    expect(wellFormedImage("a.ttf", font(3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(-3))).toBeNull();
    expect(wellFormedImage("a.ttf", font(32767))).toBeNull();
  });
});
