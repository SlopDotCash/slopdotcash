// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const webp = (version: number): Uint8Array => {
  const payload = [0x10 | (version << 1), 0x00, 0x00, 0x9d, 0x01, 0x2a, 0x01, 0x00, 0x01, 0x00, 0x00, 0x00];
  const riffSize = 4 + 8 + payload.length;
  return Uint8Array.from([
    0x52, 0x49, 0x46, 0x46, riffSize, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x20, payload.length, 0x00, 0x00, 0x00, ...payload,
  ]);
};

describe('scanner webp vp8 version (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a lossy webp as media only when its VP8 version number is a defined one", () => {
    for (const version of [0, 1, 2, 3]) expect(wellFormedImage("a.webp", webp(version))).toBe("webp");
    for (const version of [4, 5, 6, 7]) expect(wellFormedImage("a.webp", webp(version))).toBeNull();
  });
});
