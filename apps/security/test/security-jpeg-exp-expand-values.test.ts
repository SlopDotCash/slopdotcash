// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JPEG EXP segment (marker 0xDF) carries one byte holding the Eh and Ev
// expand flags, one nibble each, and each flag is 0 or 1. The segment is
// present only when expansion is required, so the byte is 0x10 (Eh),
// 0x01 (Ev), or 0x11 (both) -- never 0x00 or a nibble above 1.
const segment = (marker: number, data: ReadonlyArray<number>): number[] => [
  0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data,
];
const sof = segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const sos = segment(0xda, [1, 1, 0, 0, 63, 0]);
const jpeg = (exp: number | null): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    ...(exp === null ? [] : segment(0xdf, [exp])),
    ...sof, ...sos, 0x7f, 0xff, 0xd9,
  ]);

describe('scanner JPEG EXP expand values (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when an EXP segment's expand flags are each 0 or 1 and not both 0", () => {
    expect(wellFormedImage("a.jpg", jpeg(null))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0x10))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0x01))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0x11))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0x00))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0x20))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0x02))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0x12))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xff))).toBeNull();
    const raw = (exp: number[]): Uint8Array =>
      new Uint8Array([0xff, 0xd8, ...segment(0xdf, exp), ...sof, ...sos, 0x7f, 0xff, 0xd9]);
    expect(wellFormedImage("a.jpg", raw([0xff, 0x00]))).toBeNull();
    expect(wellFormedImage("a.jpg", raw([]))).toBeNull();
  });
});
