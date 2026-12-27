// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const segment = (marker: number, payload: Uint8Array): Uint8Array => {
  const length = payload.length + 2;
  return new Uint8Array([0xff, marker, length >> 8, length & 0xff, ...payload]);
};
const icc = (tail: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([...new TextEncoder().encode("ICC_PROFILE"), 0, ...tail]);
const sof = new Uint8Array([0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00]);
const sos = new Uint8Array([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x00, 0xff, 0x00, 0x7f, 0xff, 0xd9]);
const jpeg = (app2: Uint8Array): Uint8Array => new Uint8Array([0xff, 0xd8, ...segment(0xe2, app2), ...sof, ...sos]);

describe('scanner JPEG ICC APP2 structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its ICC APP2 segment names a real profile chunk", () => {
    expect(wellFormedImage("a.jpg", jpeg(icc([1, 1, 0x10, 0x20])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(icc([2, 3, 0x10])))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(new TextEncoder().encode("MPF\0other")))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(icc([0, 1, 0x10])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(icc([1, 0, 0x10])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(icc([3, 2, 0x10])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(icc([])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(icc([1])))).toBeNull();
  });
});
