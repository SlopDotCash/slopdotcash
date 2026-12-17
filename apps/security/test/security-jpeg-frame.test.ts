// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const jpeg = (sof: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, sof.length + 2, ...sof,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0x00, 0xff, 0x00, 0x7f,
    0xff, 0xd9,
  ]);

describe('scanner JPEG frame (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its frame header names a real image", () => {
    expect(wellFormedImage("a.jpg", jpeg([8, 0, 1, 0, 1, 1, 1, 0x11, 0]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([8, 0, 0, 0, 1, 1, 1, 0x11, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([8, 0, 1, 0, 0, 1, 1, 0x11, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0, 0, 1, 0, 1, 1, 1, 0x11, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([8, 0, 1, 0, 1, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([8, 0, 1, 0, 1, 2, 1, 0x11, 0]))).toBeNull();
    const frame = [0xff, 0xc0, 0x00, 0x0b, 8, 0, 1, 0, 1, 1, 1, 0x11, 0];
    const doubled = new Uint8Array([0xff, 0xd8, ...frame, ...frame, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x00, 0xff, 0xd9]);
    expect(wellFormedImage("a.jpg", doubled)).toBeNull();
  });
});
