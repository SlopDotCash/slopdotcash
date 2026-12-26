// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const jpeg = (sof: number[], sos: number[], scan: number[] = [0x00, 0xff, 0x00, 0x7f]): Uint8Array =>
  new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, sof.length + 2, ...sof, 0xff, 0xda, 0x00, sos.length + 2, ...sos, ...scan, 0xff, 0xd9]);

const frame = [8, 0, 1, 0, 1, 1, 1, 0x11, 0];
const scan = [1, 1, 0, 0, 63, 0];

describe('scanner JPEG structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its frame and scan name a real image", () => {
    expect(wellFormedImage("a.jpg", jpeg(frame, scan))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([], []))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([8, 0, 0, 0, 1, 1, 1, 0x11, 0], scan))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([8, 0, 1, 0, 0, 1, 1, 0x11, 0], scan))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([9, 0, 1, 0, 1, 1, 1, 0x11, 0], scan))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([8, 0, 1, 0, 1, 2, 1, 0x11, 0, 1, 0x11, 0], [1, 1, 0, 0, 63, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, [1, 9, 0, 0, 63, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, [0, 0, 63, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, scan, []))).toBeNull();
  });
});
