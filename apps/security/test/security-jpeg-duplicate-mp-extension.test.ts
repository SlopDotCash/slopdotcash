// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// An individual JPEG image carries at most one MP Extension APP2 segment
// (Multi-Picture Format, CIPA DC-007): it holds the MP Index IFD that locates
// the other images, so a second one leaves two competing indexes. Other APP2
// payloads (e.g. ICC_PROFILE) are not MP Extension segments.
const mpId = [0x4d, 0x50, 0x20, 0x45, 0x78, 0x74, 0x65, 0x6e, 0x73, 0x69, 0x6f, 0x6e, 0];
const mp = [0xff, 0xe2, 0x00, 0x19, ...mpId, 0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 0, 0];
const icc = [0xff, 0xe2, 0x00, 0x10, 0x49, 0x43, 0x43, 0x5f, 0x50, 0x52, 0x4f, 0x46, 0x49, 0x4c, 0x45, 0, 1, 1];
const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
const sof = [0xff, 0xc0, 0x00, 0x0b, 8, 0, 1, 0, 1, 1, 1, 0x11, 0];
const sos = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0];
const jpeg = (...segments: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...segments.flat(), ...sof, ...sos, 0x00, 0xff, 0xd9]);

describe('scanner JPEG duplicate MP Extension (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a JPEG with no MP Extension or a single one", () => {
    expect(wellFormedImage("a.jpg", jpeg())).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(mp))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(app0, mp))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(icc, mp))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(mp, icc))).toBe("jpeg");
  });
  it("rejects an MP Extension segment without a complete TIFF header", () => {
    const identifierOnly = [0xff, 0xe2, 0x00, 0x0f, ...mpId];
    const missingOffset = [0xff, 0xe2, 0x00, 0x13, ...mpId, 0x49, 0x49, 0x2a, 0];
    const badHeader = [0xff, 0xe2, 0x00, 0x19, ...mpId, 0x58, 0x58, 0x58, 0x58, 8, 0, 0, 0, 0, 0];
    const ifdOutside = [0xff, 0xe2, 0x00, 0x19, ...mpId, 0x49, 0x49, 0x2a, 0, 0x40, 0, 0, 0, 0, 0];
    expect(wellFormedImage("a.jpg", jpeg(identifierOnly))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(missingOffset))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(badHeader))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(ifdOutside))).toBeNull();
  });
  it("rejects a JPEG carrying two MP Extension segments", () => {
    expect(wellFormedImage("a.jpg", jpeg(mp, mp))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(mp, app0, mp))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(mp, icc, mp))).toBeNull();
  });
});
