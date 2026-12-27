// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const sof = (height: number): number[] => [0xff, 0xc0, 0x00, 0x0b, 8, (height >> 8) & 0xff, height & 0xff, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00];
const sos = [0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00];
const dnl = (length: number): number[] => [
  0xff,
  0xdc,
  (length >> 8) & 0xff,
  length & 0xff,
  ...Array.from({ length: Math.max(0, length - 2) }, (_, index) => (index === 1 ? 1 : 0)),
];
const jpeg = (height: number, tail: number[]): Uint8Array => new Uint8Array([0xff, 0xd8, ...sof(height), ...sos, 0x7f, ...tail, 0xff, 0xd9]);

describe('scanner JPEG DNL segment length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when a DNL segment carries exactly its 2-byte NL field", () => {
    expect(wellFormedImage("a.jpg", jpeg(1, []))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0, dnl(4)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0, dnl(2)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0, dnl(3)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0, dnl(5)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0, dnl(6)))).toBeNull();
  });
});
