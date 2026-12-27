// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Hand-built GIF89a, 2-color global palette, minimum LZW code size 2
// (clear = 4, end-of-information = 5). The 4x4 descriptor needs 16 pixels.
const gif = (width: number, height: number, data: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
    width, 0x00, height, 0x00, 0x80, 0x00, 0x00,
    0x00, 0x00, 0x00, 0xff, 0xff, 0xff, // global color table
    0x2c, 0x00, 0x00, 0x00, 0x00, width, 0x00, height, 0x00, 0x00, // image descriptor
    0x02, data.length, ...data, 0x00, // LZW minimum code size + one sub-block + terminator
    0x3b, // trailer
  ]);

describe("gif lzw pixel count", () => {
  it("refuses image data that ends before the descriptor's pixels", () => {
    // clear, four literal pixels, end-of-information: 4 of 16 pixels.
    expect(wellFormedImage("a.gif", gif(4, 4, [0x04, 0x00, 0x05]))).toBeNull();
    // clear, four literal pixels, then the sub-blocks simply stop.
    expect(wellFormedImage("a.gif", gif(4, 4, [0x04, 0x00]))).toBeNull();
  });

  it("refuses a code naming a dictionary entry that does not exist yet", () => {
    // clear, one literal, then code 7 while the dictionary holds only 0-5.
    expect(wellFormedImage("a.gif", gif(4, 4, [0xc4, 0x0b]))).toBeNull();
  });

  it("accepts image data decoding to the full pixel count", () => {
    // clear, sixteen literal pixels (code width grows 3 -> 4), end-of-information.
    expect(wellFormedImage("a.gif", gif(4, 4, [0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xa0, 0x00]))).toBe("gif");
    // clear, one literal pixel, end-of-information for a 1x1 image.
    expect(wellFormedImage("a.gif", gif(1, 1, [0x4c, 0x01]))).toBe("gif");
  });
});
