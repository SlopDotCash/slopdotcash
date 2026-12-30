// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (GIF89a, Plain Text Extension): the 12-byte header gives
// the text grid position and size, then the character cell width and
// height in pixels, then the text foreground/background colour indexes.
// A character cell of zero width or zero height cannot hold any
// character of the text grid, so such an extension is not a well-formed
// GIF. Plain text extensions with a real cell size are unchanged.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// GIF89a, 1x1 logical screen, no global colour table; one Plain Text
// Extension (grid at 0,0 of 1x1, cell width/height as given, colour
// indexes 0/0, text "A"), then the trailer.
const gif = (cellWidth: number, cellHeight: number): Uint8Array =>
  new Uint8Array([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x21, 0x01, 0x0c, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00,
    cellWidth, cellHeight, 0x00, 0x00,
    0x01, 0x41, 0x00, 0x3b,
  ]);

describe("scanner GIF plain text cell size (GIF89a spec: character cell width/height in pixels) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a plain text extension with a real character cell unchanged", () => {
    expect(wellFormedImage("a.gif", gif(8, 8))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(1, 1))).toBe("gif");
  });
  it("rejects a plain text extension whose character cell has zero width", () => {
    expect(wellFormedImage("a.gif", gif(0, 8))).toBeNull();
  });
  it("rejects a plain text extension whose character cell has zero height", () => {
    expect(wellFormedImage("a.gif", gif(8, 0))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, 0))).toBeNull();
  });
});
