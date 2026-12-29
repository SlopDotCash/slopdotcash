// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// SOI, an SOF segment (precision 8, 1x1, Nf components with one 3-byte
// record each), an SOS segment with one scan component, one entropy byte,
// EOI.
const jpeg = (sofMarker: number, components: number): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    0xff, sofMarker, 0x00, 8 + 3 * components, 0x08, 0x00, 0x01, 0x00, 0x01, components,
    ...Array.from({ length: components }, (_, index) => [index + 1, 0x11, 0x00]).flat(),
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0x00,
    0xff, 0xd9,
  ]);

describe('scanner JPEG SOF component count (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its frame declares at least one component", () => {
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 1))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 3))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0xc2, 3))).toBe("jpeg");
    // Nf = 0: a frame with no components at all.
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc2, 0))).toBeNull();
    // Length must match Nf: Nf = 3 with no component records, Nf = 1 with
    // trailing bytes, and a truncated header with no Nf byte at all.
    const sos = [0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x00, 0xff, 0xd9];
    expect(wellFormedImage("a.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x08, 0x08, 0x00, 0x01, 0x00, 0x01, 0x03, ...sos]))).toBeNull();
    expect(wellFormedImage("a.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0e, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, ...sos]))).toBeNull();
    expect(wellFormedImage("a.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x05, 0x08, 0x00, 0x01, ...sos]))).toBeNull();
  });
});
