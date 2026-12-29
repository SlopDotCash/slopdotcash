// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JPEG frame carries at most one EXP segment: it states how the reference
// components expand, so a second one leaves two competing expansions.
const segment = (marker: number, data: ReadonlyArray<number>): number[] => [
  0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data,
];
const sof = segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const sos = segment(0xda, [1, 1, 0, 0, 63, 0]);
const exp = (eh: number, ev: number): number[] => segment(0xdf, [eh, ev]);
const app0 = segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0]);
const jpeg = (...beforeFrame: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...beforeFrame.flat(), ...sof, ...sos, 0x7f, 0xff, 0xd9]);

describe('scanner JPEG duplicate EXP (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a JPEG with no EXP or a single EXP segment", () => {
    expect(wellFormedImage("a.jpg", jpeg())).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(exp(1, 0)))).toBe("jpeg");
  });
  it("rejects a JPEG carrying two EXP segments", () => {
    expect(wellFormedImage("a.jpg", jpeg(exp(1, 0), exp(0, 1)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(exp(1, 1), app0, exp(1, 1)))).toBeNull();
  });
});
