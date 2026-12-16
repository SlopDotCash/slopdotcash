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
  it("lists a GIF as media only when its frame lies inside the canvas it names", () => {
    expect(wellFormedImage("a.gif", gif(0, 0, 2, 2))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(1, 1, 1, 1))).toBe("gif");
    expect(wellFormedImage("a.gif", gif(0, 0, 3, 1))).toBeNull();
    expect(wellFormedImage("a.gif", gif(2, 0, 1, 1))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, 2, 1, 1))).toBeNull();
    expect(wellFormedImage("a.gif", gif(0, 0, 1, 3))).toBeNull();
  });
});
