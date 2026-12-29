// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A frame header may declare height 0 only when a DNL (define number of
// lines) segment after the first scan states the real line count. That
// count is the image height, so zero lines names no image at all.
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
// SOI, SOF0 (height declared in the frame), SOS with one scan, an optional
// DNL segment after the scan, EOI.
const jpeg = (height: number, lines: number | null): Uint8Array => {
  const sof = [0xff, 0xc0, ...u16(11), 8, ...u16(height), ...u16(1), 1, 1, 0x11, 0];
  const sos = [0xff, 0xda, ...u16(8), 1, 1, 0x00, 0, 63, 0];
  const dnl = lines === null ? [] : [0xff, 0xdc, ...u16(4), ...u16(lines)];
  return new Uint8Array([0xff, 0xd8, ...sof, ...sos, 0x00, ...dnl, 0xff, 0xd9]);
};

describe("JPEG DNL line count", () => {
  it("admits a DNL segment stating a nonzero line count", () => {
    expect(wellFormedImage("a.jpg", jpeg(0, 1))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0, 0xffff))).toBe("jpeg");
  });

  it("admits a frame with a declared height and no DNL segment", () => {
    expect(wellFormedImage("a.jpg", jpeg(1, null))).toBe("jpeg");
  });

  it("rejects a DNL segment stating zero lines", () => {
    expect(wellFormedImage("a.jpg", jpeg(0, 0))).toBeNull();
  });
});
