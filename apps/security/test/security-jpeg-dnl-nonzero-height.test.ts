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
// A baseline JPEG whose frame header declares the given height. Per
// ITU T.81, a DNL (define number of lines) segment shall only be
// present when the frame header defines the number of lines as 0.
const jpeg = (height: number, dnl: "none" | "pre" | "post" | "preSof" | "dupSof"): Uint8Array => {
  const sof = segment(0xc0, [8, (height >> 8) & 0xff, height & 0xff, 0, 16, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  const sos = segment(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);
  const dnlSegment = segment(0xdc, [0, 16]);
  const sof0 = segment(0xc0, [8, 0, 0, 0, 16, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return new Uint8Array([
    0xff,
    0xd8,
    ...(dnl === "preSof" ? dnlSegment : []),
    ...sof,
    ...(dnl === "dupSof" ? [...sof0, ...dnlSegment] : []),
    ...(dnl === "pre" ? dnlSegment : []),
    ...sos,
    0x11,
    0x22,
    ...(dnl === "post" ? dnlSegment : []),
    0xff,
    0xd9,
  ]);
};

describe('scanner JPEG DNL with nonzero frame height (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when DNL appears with a zero frame height", () => {
    expect(wellFormedImage("a.jpg", jpeg(16, "none"))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0, "post"))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(16, "post"))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(16, "pre"))).toBeNull();
    // DNL before the frame header is still DNL with a nonzero height.
    expect(wellFormedImage("a.jpg", jpeg(16, "preSof"))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0, "preSof"))).toBe("jpeg");
    // A second SOF (height 0) must not overwrite the first height.
    expect(wellFormedImage("a.jpg", jpeg(16, "dupSof"))).toBeNull();
  });
});
