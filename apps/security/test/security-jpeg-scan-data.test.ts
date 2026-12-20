// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const jpeg = (scan: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0,
    0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0,
    ...scan,
    0xff, 0xd9,
  ]);

describe('scanner JPEG scan data (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its scan carries entropy-coded data", () => {
    expect(wellFormedImage("a.jpg", jpeg([0x7f]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([0xff, 0x00]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0xff, 0xd0]))).toBeNull();
  });
});
