// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const gif = (imageData: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    ...new TextEncoder().encode("GIF89a"),
    1, 0, 1, 0, 0, 0, 0,
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0,
    2, ...imageData, 0,
    0x3b,
  ]);

describe('scanner GIF image data (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a GIF as media only when its image descriptor carries LZW data", () => {
    expect(wellFormedImage("a.gif", gif([2, 0x44, 0x01]))).toBe("gif");
    expect(wellFormedImage("a.gif", gif([]))).toBeNull();
  });
});
