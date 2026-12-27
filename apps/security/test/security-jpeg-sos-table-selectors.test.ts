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
// SOF0: 8-bit precision, 1x1, one component (id 1, 1x1 sampling, quant table 0).
const sof = segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
// SOS payload: Ns, then (component id, DC/AC table selector) pairs, Ss=0, Se=63, Ah/Al=0.
const jpeg = (sosPayload: number[]): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...sof, ...segment(0xda, sosPayload), 0x2a, 0xff, 0xd9]);

describe('scanner JPEG SOS table selectors (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when SOS DC/AC table selectors are in 0..3", () => {
    expect(wellFormedImage("a.jpg", jpeg([1, 1, 0x00, 0, 63, 0]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([1, 1, 0x33, 0, 63, 0]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([1, 1, 0x40, 0, 63, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([1, 1, 0x04, 0, 63, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([1, 1, 0xff, 0, 63, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([2, 1, 0x00, 2, 0x09, 0, 63, 0]))).toBeNull();
  });
});
