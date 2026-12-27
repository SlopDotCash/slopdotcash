// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const segment = (marker: number, payload: number[]): number[] => [
  0xff,
  marker,
  (payload.length + 2) >> 8,
  (payload.length + 2) & 0xff,
  ...payload,
];
// Frame: 8-bit precision, 1x1, one component (id 1, 1x1 sampling, quant table 0).
// Scan payload: Ns=1, component id 1 with table selectors 0, then Ss, Se, Ah/Al.
const jpeg = (sofMarker: number, ss: number, se: number, ahAl: number): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    ...segment(sofMarker, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0x00, ss, se, ahAl]),
    0x2a, 0xff, 0xd9,
  ]);

describe('scanner JPEG SOS spectral selection (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a sequential JPEG as media only when its scan spans Ss=0..Se=63 with Ah/Al=0", () => {
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 0, 63, 0))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0xc1, 0, 63, 0))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 1, 63, 0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 0, 62, 0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 0, 64, 0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 0, 63, 0x01))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc0, 0, 63, 0x10))).toBeNull();
  });

  it("lists a progressive JPEG as media only when its scan selects a coefficient range within 0..63", () => {
    expect(wellFormedImage("a.jpg", jpeg(0xc2, 0, 0, 0))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0xc2, 1, 5, 0x01))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0xc2, 0, 5, 0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc2, 5, 3, 0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc2, 1, 64, 0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xc2, 64, 64, 0))).toBeNull();
  });
});
