// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (GIF89a): the Logical Screen Descriptor packed field
// carries a Global Color Table Flag (bit 7) and a Sort Flag (bit 3)
// that says whether the Global Color Table is sorted by decreasing
// importance; the Image Descriptor packed field likewise carries a
// Local Color Table Flag (bit 7) and a Sort Flag (bit 5) for the Local
// Color Table. A sort flag describes a color table, so it is only
// meaningful when the matching color table flag is set: a GIF that
// claims a sorted global or local color table while carrying no such
// table is not a well-formed GIF.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));

// Minimal 1x1 GIF: header, logical screen descriptor, optional global
// color table (2 entries when the flag is set), one image descriptor,
// optional local color table (2 entries when the flag is set), LZW
// minimum code size, one data sub-block, block terminator, trailer.
const gif = (screenPacked: number, imagePacked: number): Uint8Array =>
  new Uint8Array([
    ...ascii("GIF89a"),
    1, 0, 1, 0, screenPacked, 0, 0,
    ...(screenPacked & 0x80 ? [0, 0, 0, 255, 255, 255] : []),
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, imagePacked,
    ...(imagePacked & 0x80 ? [0, 0, 0, 255, 255, 255] : []),
    2, 2, 0x44, 0x01, 0, 0x3b,
  ]);

describe("scanner GIF sort flag without a color table (GIF89a sort flags) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a GIF with a sorted global color table", () => {
    expect(wellFormedImage("a.gif", gif(0x88, 0))).toBe("gif");
  });
  it("admits a GIF with no color table and no sort flag", () => {
    expect(wellFormedImage("a.gif", gif(0, 0))).toBe("gif");
  });
  it("admits a GIF with a sorted local color table", () => {
    expect(wellFormedImage("a.gif", gif(0, 0xa0))).toBe("gif");
  });
  it("rejects a global sort flag with no global color table", () => {
    expect(wellFormedImage("a.gif", gif(0x08, 0))).toBeNull();
  });
  it("rejects a local sort flag with no local color table", () => {
    expect(wellFormedImage("a.gif", gif(0, 0x20))).toBeNull();
  });
  it("rejects both sort flags with no color tables", () => {
    expect(wellFormedImage("a.gif", gif(0x08, 0x20))).toBeNull();
  });
});
