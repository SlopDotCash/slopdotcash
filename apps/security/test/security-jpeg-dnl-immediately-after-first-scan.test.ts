// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const segment = (marker: number, data: ReadonlyArray<number>): Array<number> => [
  0xff,
  marker,
  ((data.length + 2) >> 8) & 0xff,
  (data.length + 2) & 0xff,
  ...data,
];
// ITU T.81 compressed-data syntax places the optional DNL (define
// number of lines) segment immediately after the first scan, before
// any further scan or other segment.
const sof = segment(0xc0, [8, 0, 0, 0, 16, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const sos = segment(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);
const dnl = segment(0xdc, [0, 16]);
const comment = segment(0xfe, [0x41]);
const jpeg = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...sof, ...parts.flat(), 0xff, 0xd9]);
const scan: ReadonlyArray<number> = [...sos, 0x11, 0x22];

describe('scanner JPEG DNL placement (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when DNL immediately follows the first scan", () => {
    expect(wellFormedImage("a.jpg", jpeg(scan))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(scan, dnl))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(scan, dnl, scan))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(scan, comment, dnl))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(scan, scan, dnl))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(scan, dnl, dnl))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dnl, scan))).toBeNull();
  });
});
