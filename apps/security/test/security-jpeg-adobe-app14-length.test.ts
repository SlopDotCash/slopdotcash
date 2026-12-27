// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const seg = (marker: number, data: number[]): number[] => [0xff, marker, 0, data.length + 2, ...data];
const adobe = [...new TextEncoder().encode("Adobe"), 0, 100, 0, 0, 0, 0, 1];
const sof = seg(0xc0, [8, 0, 1, 0, 1, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const sos = seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);
const jpg = (app14: number[] | null): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...(app14 === null ? [] : seg(0xee, app14)), ...sof, ...sos, 0x00, 0xff, 0xd9]);

describe('scanner JPEG Adobe APP14 length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when an Adobe APP14 segment carries exactly its 12 defined bytes", () => {
    expect(wellFormedImage("a.jpg", jpg(null))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg(adobe))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg(adobe.slice(0, 6)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg(adobe.slice(0, 11)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([...adobe, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([1, 2, 3]))).toBe("jpeg");
  });
});
