// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JFXX APP0 segment is the JFIF extension segment and must immediately
// follow the JFIF APP0 segment it extends. A JFXX segment standing alone, or
// separated from the JFIF segment by any other segment, extends nothing.
const seg = (marker: number, data: number[]): number[] => [0xff, marker, 0, data.length + 2, ...data];
const jfif = (): number[] => seg(0xe0, [...new TextEncoder().encode("JFIF"), 0, 1, 2, 1, 0, 72, 0, 72, 0, 0]);
const jfxx = (): number[] => seg(0xe0, [...new TextEncoder().encode("JFXX"), 0, 0x13, 1, 1, 9, 9, 9]);
const comment = seg(0xfe, [1, 2, 3]);
const sof = seg(0xc0, [8, 0, 1, 0, 1, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const sos = seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);
const jpg = (head: number[][]): Uint8Array => new Uint8Array([0xff, 0xd8, ...head.flat(), ...sof, ...sos, 0x00, 0xff, 0xd9]);

describe('scanner JPEG JFXX after JFIF (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a JPEG with no JFXX segment or one immediately after the JFIF segment", () => {
    expect(wellFormedImage("a.jpg", jpg([]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg([jfif()]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg([jfif(), jfxx()]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg([comment, jfif(), jfxx()]))).toBe("jpeg");
  });
  it("rejects a JFXX segment that does not immediately follow the JFIF segment", () => {
    expect(wellFormedImage("a.jpg", jpg([jfxx()]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([jfif(), comment, jfxx()]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([comment, jfxx()]))).toBeNull();
  });
});
