// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JFXX APP0 segment is the single JFIF extension segment carrying the
// thumbnail; a JPEG carries at most one. A second JFXX APP0 segment (whether
// adjacent or separated by another segment) leaves two competing thumbnails.
const seg = (marker: number, data: number[]): number[] => [0xff, marker, 0, data.length + 2, ...data];
const jfxx = (): number[] => seg(0xe0, [...new TextEncoder().encode("JFXX"), 0, 0x13, 1, 1, 9, 9, 9]);
const jfif = (): number[] => seg(0xe0, [...new TextEncoder().encode("JFIF"), 0, 1, 2, 1, 0, 72, 0, 72, 0, 0]);
const comment = seg(0xfe, [1, 2, 3]);
const sof = seg(0xc0, [8, 0, 1, 0, 1, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const sos = seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);
const jpg = (head: number[][]): Uint8Array => new Uint8Array([0xff, 0xd8, ...head.flat(), ...sof, ...sos, 0x00, 0xff, 0xd9]);

describe('scanner JPEG duplicate JFXX APP0 (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when it carries at most one JFXX APP0 segment", () => {
    expect(wellFormedImage("a.jpg", jpg([]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg([jfxx()]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg([jfif(), jfxx()]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg([jfxx(), jfxx()]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([jfxx(), comment, jfxx()]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([seg(0xe0, [1, 2, 3]), seg(0xe0, [4, 5, 6])]))).toBe("jpeg");
  });
});
