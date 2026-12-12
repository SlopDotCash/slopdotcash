// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const gif = (canvasWidth: number, canvasHeight: number, width: number, height: number, codeSize: number): Uint8Array =>
  new Uint8Array([
    ...new TextEncoder().encode("GIF89a"),
    canvasWidth, 0, canvasHeight, 0, 0, 0, 0,
    0x2c, 0, 0, 0, 0, width, 0, height, 0, 0,
    codeSize, 2, 0x44, 0x01, 0,
    0x3b,
  ]);

describe('scanner GIF structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its canvas, frame and LZW code size name a real image", () => {
    expect(wellFormedImage("a.gif", gif(1, 1, 1, 1, 2))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, 1, 1, 1, 2))).toBeNull();
    expect(wellFormedImage("a.gif", gif(1, 0, 1, 1, 2))).toBeNull();
    expect(wellFormedImage("a.gif", gif(1, 1, 0, 1, 2))).toBeNull();
    expect(wellFormedImage("a.gif", gif(1, 1, 1, 1, 255))).toBeNull();
    expect(wellFormedImage("a.gif", gif(1, 1, 1, 1, 1))).toBeNull();
  });
});
