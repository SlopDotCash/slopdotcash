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
// SOS: one component (id 1, tables 0), Ss=0, Se=63, Ah/Al=0; then one scan byte.
const sos = segment(0xda, [1, 1, 0, 0, 63, 0]);
const jpeg = (dac: number[] | null): Uint8Array =>
  new Uint8Array([
    0xff,
    0xd8,
    ...sof,
    ...(dac === null ? [] : segment(0xcc, dac)),
    ...sos,
    0x2a,
    0xff,
    0xd9,
  ]);

describe('scanner JPEG DAC segment length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when a DAC segment carries whole 2-byte conditioning entries", () => {
    expect(wellFormedImage("a.jpg", jpeg(null))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([0x00, 0x05]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([0x00, 0x05, 0x10, 0x05]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0x00]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0x00, 0x05, 0x10]))).toBeNull();
  });
});
