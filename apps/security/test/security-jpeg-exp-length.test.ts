// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const sof = [0xff, 0xc0, 0x00, 0x0b, 8, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00];
const sos = [0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00];
const exp = (length: number): number[] => [
  0xff,
  0xdf,
  (length >> 8) & 0xff,
  length & 0xff,
  ...Array.from({ length: Math.max(0, length - 2) }, () => 1),
];
const jpeg = (head: number[]): Uint8Array => new Uint8Array([0xff, 0xd8, ...head, ...sof, ...sos, 0x7f, 0xff, 0xd9]);

describe('scanner JPEG EXP segment length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when an EXP segment carries exactly its 1-byte Exp field", () => {
    expect(wellFormedImage("a.jpg", jpeg([]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(exp(3)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(exp(2)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(exp(4)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(exp(5)))).toBeNull();
  });
});
