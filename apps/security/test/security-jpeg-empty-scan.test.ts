// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const soi = [0xff, 0xd8];
const eoi = [0xff, 0xd9];
// SOF0: 8-bit, 1x1, one component (id 1, 1x1 sampling, quant table 0).
const sof = [0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00];
// SOS: one component (id 1, DC/AC table 0), Ss=0, Se=63, Ah/Al=0.
const sos = [0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00];
const jpeg = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => new Uint8Array(parts.flat());

describe("jpeg scan entropy", () => {
  it("refuses a scan with no entropy-coded data", () => {
    expect(wellFormedImage("a.jpg", jpeg(soi, sof, sos, eoi))).toBeNull();
  });

  it("refuses a scan holding only restart markers or fill bytes", () => {
    expect(wellFormedImage("a.jpg", jpeg(soi, sof, sos, [0xff, 0xd0], eoi))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(soi, sof, sos, [0xff], eoi))).toBeNull();
  });

  it("refuses a later empty scan after a real one", () => {
    expect(wellFormedImage("a.jpg", jpeg(soi, sof, sos, [0x3f], sos, eoi))).toBeNull();
  });

  it("accepts scans with entropy bytes, stuffed 0xff, and restart markers", () => {
    expect(wellFormedImage("a.jpg", jpeg(soi, sof, sos, [0x3f], eoi))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(soi, sof, sos, [0xff, 0x00], eoi))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(soi, sof, sos, [0x3f, 0xff, 0xd0, 0x7f], eoi))).toBe("jpeg");
  });
});
