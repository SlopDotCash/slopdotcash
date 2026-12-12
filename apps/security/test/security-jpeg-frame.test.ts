// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const soi = [0xff, 0xd8];
const eoi = [0xff, 0xd9];
const sof = [0xff, 0xc0, 0x00, 0x0b, 8, 0, 1, 0, 1, 1, 1, 0x11, 0];
const sos = [0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 63, 0];
const jpeg = (...parts: number[][]): Uint8Array => new Uint8Array(parts.flat());

describe('scanner JPEG frame structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its frame and scan headers name the components they carry", () => {
    expect(wellFormedImage("a.jpg", jpeg(soi, sof, sos, [0x11], eoi))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(soi, [0xff, 0xc0, 0x00, 0x02], [0xff, 0xda, 0x00, 0x02], [0x11], eoi))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(soi, sof, sof, sos, [0x11], eoi))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(soi, [0xff, 0xc0, 0x00, 0x0b, 8, 0, 1, 0, 0, 1, 1, 0x11, 0], sos, [0x11], eoi))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(soi, sof, [0xff, 0xda, 0x00, 0x06, 0, 0, 63, 0], [0x11], eoi))).toBeNull();
  });
});
