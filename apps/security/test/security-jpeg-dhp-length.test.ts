// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A DHP (define hierarchical progression) segment carries the same frame
// header as a start-of-frame segment: precision, height, width, the number
// of components Nf, and three bytes per component, so its length Lp must be
// exactly 8 + 3 * Nf with at least one component.
const seg = (marker: number, data: number[]): number[] => [0xff, marker, 0, data.length + 2, ...data];
const dhp = (components: number, specs: number): number[] =>
  seg(0xde, [8, 0, 1, 0, 1, components, ...Array.from({ length: specs }, (_, index) => [index + 1, 0x22, 0]).flat()]);
const comment = seg(0xfe, [1, 2, 3]);
const sof = seg(0xc0, [8, 0, 1, 0, 1, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
const sos = seg(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);
const jpg = (head: number[][]): Uint8Array => new Uint8Array([0xff, 0xd8, ...head.flat(), ...sof, ...sos, 0x00, 0xff, 0xd9]);

describe('scanner JPEG DHP length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a JPEG with no DHP segment or one whose length matches its component count", () => {
    expect(wellFormedImage("a.jpg", jpg([]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg([dhp(1, 1)]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg([dhp(3, 3)]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpg([comment, dhp(2, 2)]))).toBe("jpeg");
  });
  it("rejects a DHP segment whose length does not match its component count", () => {
    expect(wellFormedImage("a.jpg", jpg([dhp(3, 1)]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([dhp(1, 3)]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([dhp(0, 0)]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpg([comment, dhp(2, 1)]))).toBeNull();
  });
});
