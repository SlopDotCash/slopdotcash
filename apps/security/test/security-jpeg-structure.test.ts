// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const jpeg = (sof: ReadonlyArray<number>, sos: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, 0xff, 0xc0, ...sof, 0xff, 0xda, ...sos, 0x00, 0xff, 0xd9]);

const frame = [0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00];
const scan = [0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00];

describe('scanner JPEG structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its frame and scan name a real image", () => {
    expect(wellFormedImage("a.jpg", jpeg(frame, scan))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([0x00, 0x02], scan))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x00, 0x01, 0x01, 0x11, 0x00], scan))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(frame, [0x00, 0x02]))).toBeNull();
  });
});
