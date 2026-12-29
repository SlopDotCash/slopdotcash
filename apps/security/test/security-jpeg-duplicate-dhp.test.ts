// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JPEG hierarchical frame carries at most one DHP (Define Hierarchical
// Progression, marker 0xDE) segment; it declares the reference-component
// dimensions the differential frames build on (ITU T.81 hierarchical mode).
const dhp = [0xff, 0xde, 0x00, 0x0b, 8, 0, 1, 0, 1, 1, 1, 0x11, 0];
const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
const sof = [0xff, 0xc0, 0x00, 0x0b, 8, 0, 1, 0, 1, 1, 1, 0x11, 0];
const sos = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0];
const jpeg = (...segments: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...segments.flat(), ...sof, ...sos, 0x00, 0xff, 0xd9]);

describe('scanner JPEG duplicate DHP (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a JPEG with no DHP or a single one", () => {
    expect(wellFormedImage("a.jpg", jpeg())).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(dhp))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(app0, dhp))).toBe("jpeg");
  });
  it("rejects a DHP whose header is absent or self-contradictory", () => {
    const emptyDhp = [0xff, 0xde, 0x00, 0x02];
    const nfMismatch = [0xff, 0xde, 0x00, 0x0b, 8, 0, 1, 0, 1, 3, 1, 0x11, 0];
    const zeroDims = [0xff, 0xde, 0x00, 0x0b, 8, 0, 0, 0, 0, 1, 1, 0x11, 0];
    expect(wellFormedImage("a.jpg", jpeg(emptyDhp))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(nfMismatch))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(zeroDims))).toBeNull();
  });
  it("rejects a JPEG carrying two DHP segments", () => {
    expect(wellFormedImage("a.jpg", jpeg(dhp, dhp))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dhp, app0, dhp))).toBeNull();
  });
});
