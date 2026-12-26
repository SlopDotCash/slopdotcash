// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const gif = (left: number, top: number, width: number, height: number): Uint8Array =>
  new Uint8Array([
    ...new TextEncoder().encode("GIF89a"),
    2, 0, 2, 0, 0, 0, 0,
    0x2c, left, 0, top, 0, width, 0, height, 0, 0,
    2, 2, 0x44, 0x01, 0,
    0x3b,
  ]);

describe('scanner GIF frame bounds (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its frame fits inside the logical screen", () => {
    expect(wellFormedImage("a.gif", gif(0, 0, 2, 2))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(1, 1, 1, 1))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, 0, 3, 2))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, 0, 2, 3))).toBeNull();
    expect(wellFormedImage("a.gif", gif(2, 0, 1, 1))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, 2, 1, 1))).toBeNull();
  });

  it("rejects a fitting frame whose image data is truncated", () => {
    const whole = gif(0, 0, 2, 2);
    expect(wellFormedImage("a.gif", whole)).toBe("gif");
    // Sub-block declares 2 data bytes but only 1 is present.
    expect(wellFormedImage("a.gif", whole.slice(0, 26))).toBeNull();
    // Image data complete but the block terminator is missing.
    expect(wellFormedImage("a.gif", whole.slice(0, 27))).toBeNull();
    // Trailer where the block terminator belongs.
    expect(wellFormedImage("a.gif", new Uint8Array([...whole.slice(0, 27), 0x3b]))).toBeNull();
    // Sub-block size overstates the bytes that follow.
    const overstated = new Uint8Array(whole);
    overstated[24] = 5;
    expect(wellFormedImage("a.gif", overstated)).toBeNull();
    // Local color table flag set but the table runs past the data.
    const localTable = new Uint8Array(whole);
    localTable[22] = 0x80;
    expect(wellFormedImage("a.gif", localTable)).toBeNull();
    // A plain-text extension likewise counts only once its
    // sub-blocks validate.
    const plainText = new Uint8Array([
      ...whole.slice(0, 13),
      0x21, 0x01, 0x0c, 0, 0, 0, 0, 2, 0, 2, 0, 1, 1, 0, 0,
      2, 0x44, 0x01, 0,
      0x3b,
    ]);
    expect(wellFormedImage("a.gif", plainText)).toBe("gif");
    expect(wellFormedImage("a.gif", plainText.slice(0, plainText.length - 2))).toBeNull();
  });
});
