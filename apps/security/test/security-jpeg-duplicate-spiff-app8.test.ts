// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A SPIFF (ISO/IEC 10918-3) JPEG carries at most one APP8 "SPIFF\0" header
// segment; it declares the image dimensions, colour space and resolution, so
// a second header leaves two competing declarations.
const spiff = [0xff, 0xe8, 0x00, 0x20, 0x53, 0x50, 0x49, 0x46, 0x46, 0, 2, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
const sof = [0xff, 0xc0, 0x00, 0x0b, 8, 0, 1, 0, 1, 1, 1, 0x11, 0];
const sos = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0];
const jpeg = (...segments: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...segments.flat(), ...sof, ...sos, 0x00, 0xff, 0xd9]);

describe('scanner JPEG duplicate SPIFF APP8 (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a JPEG with no SPIFF header or a single one", () => {
    expect(wellFormedImage("a.jpg", jpeg())).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(spiff))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(app0, spiff))).toBe("jpeg");
  });
  it("rejects a JPEG carrying two SPIFF APP8 header segments", () => {
    expect(wellFormedImage("a.jpg", jpeg(spiff, spiff))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(spiff, app0, spiff))).toBeNull();
  });
});
