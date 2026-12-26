// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const concatBytes = (parts: ReadonlyArray<Uint8Array>): Uint8Array => Uint8Array.from(parts.flatMap((part) => [...part]));
const startOfFrame = (width: number, height: number): Uint8Array =>
  Uint8Array.from([
    0xff, 0xc0, 0x00, 0x11, 0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
  ]);
const scanHeader = Uint8Array.from([0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00]);
const soi = Uint8Array.from([0xff, 0xd8]);
const eoi = Uint8Array.from([0xff, 0xd9]);
const scan = new Uint8Array(300).fill(0x11);
const huffmanTable = Uint8Array.from([0xff, 0xc4, 0x00, 0x05, 0x00, 0x01, 0x02]);

describe('scanner JPEG frame headers (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when it names exactly one frame", () => {
    expect(wellFormedImage("a.jpg", concatBytes([soi, startOfFrame(320, 180), scanHeader, scan, eoi]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", concatBytes([soi, huffmanTable, startOfFrame(320, 180), scanHeader, scan, eoi]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", concatBytes([soi, startOfFrame(320, 180), startOfFrame(4000, 3000), scanHeader, scan, eoi]))).toBeNull();
    expect(wellFormedImage("a.jpg", concatBytes([soi, startOfFrame(320, 180), scanHeader, scan, startOfFrame(4000, 3000), eoi]))).toBeNull();
  });
});
