// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function segment(marker: number, payload: ReadonlyArray<number>): number[] {
  const length = payload.length + 2;
  return [0xff, marker, (length >> 8) & 0xff, length & 0xff, ...payload];
}

// A start-of-frame segment is Lf(2) P(1) Y(2) X(2) Nf(1) followed by a
// 3-byte specification per component, so Lf must equal 8 + 3*Nf, Nf >= 1.
function sof(marker: number, specs: number, declared = specs, extra = 0): number[] {
  const payload = [8, 0, 1, 0, 1, declared];
  for (let i = 0; i < specs; i += 1) payload.push(i + 1, 0x11, 0);
  for (let i = 0; i < extra; i += 1) payload.push(0);
  return segment(marker, payload);
}

const sos = segment(0xda, [1, 1, 0x00, 0, 63, 0]);

function jpeg(...segments: ReadonlyArray<ReadonlyArray<number>>): Uint8Array {
  return new Uint8Array([0xff, 0xd8, ...segments.flat(), 0x7f, 0xff, 0xd9]);
}

describe("jpeg start-of-frame length", () => {
  it("accepts frame headers whose length matches the component count", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc0, 1), sos))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc0, 3), sos))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc0, 4), sos))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc2, 3), sos))).toBe("jpeg");
  });

  it("rejects frame headers whose length does not hold the declared components", () => {
    expect(wellFormedImage("a.jpg", jpeg(segment(0xc0, []), sos))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc0, 0, 3), sos))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc0, 2, 3), sos))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc0, 1, 1, 6), sos))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(sof(0xc0, 0, 0), sos))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(segment(0xc0, [8, 0, 1]), sos))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(segment(0xc0, [8, 0, 1, 0, 1]), sos))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(segment(0xc0, [8, 0, 1]), sos))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(segment(0xc0, [8, 0, 1, 0, 1]), sos))).toBeNull();
  });
});
