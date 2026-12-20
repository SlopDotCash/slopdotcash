// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const webp = (width: number, height: number): Uint8Array =>
  new Uint8Array([
    ...new TextEncoder().encode("RIFF"),
    22, 0, 0, 0,
    ...new TextEncoder().encode("WEBPVP8 "),
    10, 0, 0, 0,
    0x10, 0, 0, 0x9d, 0x01, 0x2a,
    width & 0xff, (width >> 8) & 0x3f,
    height & 0xff, (height >> 8) & 0x3f,
  ]);

describe('scanner WebP VP8 dimensions (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a lossy WebP as media only when its keyframe names a real width and height", () => {
    expect(wellFormedImage("a.webp", webp(1, 1))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(0, 1))).toBeNull();
    expect(wellFormedImage("a.webp", webp(1, 0))).toBeNull();
    expect(wellFormedImage("a.webp", webp(0, 0))).toBeNull();
  });
});
