// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JPEG scan carries at most one DRI segment: it defines the restart
// interval for the scan that follows, so a second one before that scan
// redefines the interval. A later scan may define its own again.
const segment = (marker: number, data: ReadonlyArray<number>): number[] => [
  0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data,
];
const sof = segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const sos = segment(0xda, [1, 1, 0, 0, 63, 0]);
const dri = (interval: number): number[] => segment(0xdd, [(interval >> 8) & 0xff, interval & 0xff]);
const app0 = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0]);
const jpeg = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...parts.flat(), 0xff, 0xd9]);

describe('scanner JPEG duplicate DRI (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a JPEG with no DRI, one DRI, or one DRI per scan", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof, sos, [0x7f]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(dri(2), sof, sos, [0x7f]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(dri(2), sof, sos, [0x7f], dri(4), sos, [0x7f]))).toBe("jpeg");
  });
  it("rejects a JPEG carrying two DRI segments before one scan", () => {
    expect(wellFormedImage("a.jpg", jpeg(dri(2), dri(4), sof, sos, [0x7f]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dri(2), app0, dri(2), sof, sos, [0x7f]))).toBeNull();
  });
});
