// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const frame = Uint8Array.from([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]);
const scan = (payload: number[]): Uint8Array =>
  Uint8Array.from([0xff, 0xda, 0x00, payload.length + 2, ...payload, 0x00, 0xff, 0x00, 0x7f]);
const jpeg = (...parts: Uint8Array[]): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...parts.flatMap((part) => [...part]), 0xff, 0xd9]);

describe('scanner JPEG structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its single frame and scan name the same components", () => {
    expect(wellFormedImage("a.jpg", jpeg(frame, scan([1, 1, 0, 0, 0x3f, 0])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(Uint8Array.from([0xff, 0xc0, 0x00, 0x02]), scan([1, 1, 0, 0, 0x3f, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, frame, scan([1, 1, 0, 0, 0x3f, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, scan([])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, scan([1, 9, 0, 0, 0x3f, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, scan([2, 1, 0, 1, 0, 0, 0x3f, 0])))).toBeNull();
  });

  it("rejects frame and scan headers whose precision, sampling, or table selectors are impossible", () => {
    const variant = (index: number, value: number): Uint8Array =>
      Uint8Array.from(frame.map((byte, at) => (at === index ? value : byte)));
    const goodScan = scan([1, 1, 0, 0, 0x3f, 0]);
    // Precision byte (frame offset 4) must be 8/9/12 for a DCT frame.
    expect(wellFormedImage("a.jpg", jpeg(variant(4, 0), goodScan))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(variant(4, 12), goodScan))).toBe("jpeg");
    // Sampling nibbles (offset 11) are each 1..4; quantisation selector (12) is 0..3.
    expect(wellFormedImage("a.jpg", jpeg(variant(11, 0x00), goodScan))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(variant(11, 0x51), goodScan))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(variant(11, 0x22), goodScan))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(variant(12, 4), goodScan))).toBeNull();
    // Scan DC/AC table selectors are 0..3 and Ss <= Se <= 63, Ah/Al <= 13.
    expect(wellFormedImage("a.jpg", jpeg(frame, scan([1, 1, 0x40, 0, 0x3f, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, scan([1, 1, 0x04, 0, 0x3f, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, scan([1, 1, 0x11, 0, 0x3f, 0])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(frame, scan([1, 1, 0, 0x3f, 0, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, scan([1, 1, 0, 0, 64, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, scan([1, 1, 0, 0, 0x3f, 0xe0])))).toBeNull();
  });
});
