// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const gif = (grid: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    ...new TextEncoder().encode("GIF89a"),
    8, 0, 8, 0, 0, 0, 0,
    0x21, 0x01, 0x0c, ...grid, 0, 0,
    1, 0x41, 0,
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0,
    2, 2, 0x44, 0x01, 0,
    0x3b,
  ]);

describe('scanner GIF plain text extension (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its plain text grid fits the logical screen with nonzero cells", () => {
    expect(wellFormedImage("a.gif", gif([0, 0, 0, 0, 8, 0, 8, 0, 8, 8]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif([4, 0, 4, 0, 4, 0, 4, 0, 4, 4]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif([0, 0, 0, 0, 0, 0, 8, 0, 8, 8]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([0, 0, 0, 0, 8, 0, 0, 0, 8, 8]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([0, 0, 0, 0, 8, 0, 8, 0, 0, 8]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([0, 0, 0, 0, 8, 0, 8, 0, 8, 0]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([7, 0, 0, 0, 2, 0, 8, 0, 8, 8]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([0, 0, 7, 0, 8, 0, 2, 0, 8, 8]))).toBeNull();
    expect(wellFormedImage("a.gif", gif([8, 0, 0, 0, 1, 0, 8, 0, 8, 8]))).toBeNull();
  });
});
