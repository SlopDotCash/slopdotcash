// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JPEG carries at most one DNL segment: it defines the number of lines
// left as zero in the frame header, so a second one redefines the height.
const segment = (marker: number, data: ReadonlyArray<number>): number[] => [
  0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data,
];
const sof = (height: number): number[] => segment(0xc0, [8, (height >> 8) & 0xff, height & 0xff, 0, 1, 1, 1, 0x11, 0]);
const sos = segment(0xda, [1, 1, 0, 0, 63, 0]);
const dnl = (lines: number): number[] => segment(0xdc, [(lines >> 8) & 0xff, lines & 0xff]);
const app0 = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0]);
const jpeg = (height: number, ...afterScan: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...sof(height), ...sos, 0x7f, ...afterScan.flat(), 0xff, 0xd9]);

describe('scanner JPEG duplicate DNL (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a JPEG with no DNL or a single DNL", () => {
    expect(wellFormedImage("a.jpg", jpeg(1))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0, dnl(1)))).toBe("jpeg");
  });
  it("rejects a JPEG carrying two DNL segments", () => {
    expect(wellFormedImage("a.jpg", jpeg(0, dnl(1), dnl(2)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0, dnl(1), app0, dnl(1)))).toBeNull();
  });
});
