// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const jpeg = (identifiers: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 8 + 3 * identifiers.length, 0x08, 0x00, 0x01, 0x00, 0x01, identifiers.length,
    ...identifiers.flatMap((identifier) => [identifier, 0x11, 0x00]),
    0xff, 0xda, 0x00, 0x08, 0x01, identifiers[0] ?? 1, 0x00, 0x00, 0x3f, 0x00,
    0x00, 0xff, 0x00, 0x7f, 0xff, 0xd9,
  ]);

describe('scanner JPEG frame structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its frame component identifiers are distinct", () => {
    expect(wellFormedImage("a.jpg", jpeg([1]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([1, 2, 3]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([1, 1]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([1, 2, 1]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([2, 2]))).toBeNull();
  });
});
