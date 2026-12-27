// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const jpeg = (restarts: ReadonlyArray<number>): Uint8Array =>
  Uint8Array.from([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0x00,
    ...restarts.flatMap((marker) => [0xff, marker, 0x00]),
    0xff, 0xd9,
  ]);

describe('scanner jpeg restart sequence (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a jpeg as media only when its scan restart markers cycle RST0 through RST7 in order", () => {
    expect(wellFormedImage("a.jpg", jpeg([]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([0xd0, 0xd1]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd0]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([0xd1]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0xd0, 0xd0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0xd0, 0xd2]))).toBeNull();
  });
});
