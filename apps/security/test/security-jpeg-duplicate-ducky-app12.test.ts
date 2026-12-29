// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JPEG carries at most one APP12 "Ducky" segment: the Photoshop
// Save-for-Web quality record for the whole image. A second one leaves
// two competing quality records.
const text = (value: string): number[] => [...value].map((char) => char.charCodeAt(0));
const ducky = [0xff, 0xec, 0x00, 0x12, ...text("Ducky\0"), 1, 0, 4, 0, 0, 0, 0, 0, 0, 0];
const app12 = [0xff, 0xec, 0x00, 0x08, ...text("Other\0")];
const app0 = [0xff, 0xe0, 0x00, 0x10, ...text("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0];
const sof = [0xff, 0xc0, 0x00, 0x0b, 8, 0, 1, 0, 1, 1, 1, 0x11, 0];
const sos = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0];
const jpeg = (...segments: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...segments.flat(), ...sof, ...sos, 0x00, 0xff, 0xd9]);

describe('scanner JPEG duplicate Ducky APP12 (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a JPEG with no Ducky segment or a single one", () => {
    expect(wellFormedImage("a.jpg", jpeg())).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(ducky))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(app0, ducky))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(ducky, app12))).toBe("jpeg");
  });
  it("rejects a JPEG carrying two Ducky APP12 segments", () => {
    expect(wellFormedImage("a.jpg", jpeg(ducky, ducky))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(ducky, app0, ducky))).toBeNull();
  });
});
