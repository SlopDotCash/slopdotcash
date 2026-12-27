// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const segment = (marker: number, payload: ReadonlyArray<number>): number[] => [
  0xff,
  marker,
  (payload.length + 2) >> 8,
  (payload.length + 2) & 0xff,
  ...payload,
];
// SOF0: precision 8, the given height, width 1, one component.
const sof = (height: number): number[] => segment(0xc0, [8, height >> 8, height & 0xff, 0, 1, 1, 1, 0x11, 0]);
const sos = segment(0xda, [1, 1, 0, 0, 63, 0]);
const dnl = segment(0xdc, [0, 1]);
const jpeg = (height: number, dnlAt: "none" | "before-scan" | "after-scan", dnlSegment: ReadonlyArray<number> = dnl): Uint8Array =>
  new Uint8Array([
    0xff,
    0xd8,
    ...sof(height),
    ...(dnlAt === "before-scan" ? dnlSegment : []),
    ...sos,
    0x7f,
    ...(dnlAt === "after-scan" ? dnlSegment : []),
    0xff,
    0xd9,
  ]);

describe('scanner JPEG SOF zero height (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a zero-height JPEG as media only when a DNL segment after the first scan defines its line count", () => {
    expect(wellFormedImage("a.jpg", jpeg(1, "none"))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0, "after-scan"))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0, "none"))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0, "before-scan"))).toBeNull();
    // A DNL marker alone does not define the height: length 2 carries no NL
    // bytes, length 3 only one, and NL = 0 defines zero lines.
    expect(wellFormedImage("a.jpg", jpeg(0, "after-scan", segment(0xdc, [])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0, "after-scan", segment(0xdc, [1])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0, "after-scan", segment(0xdc, [0, 0])))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0, "after-scan", segment(0xdc, [1, 0])))).toBe("jpeg");
  });
});
