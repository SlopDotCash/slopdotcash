// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The WebP container specification sets the VP8X alpha flag (0x10) when the
// file carries alpha data in an ALPH chunk; an ALPH chunk under a VP8X header
// whose alpha flag is clear contradicts the header.
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => {
  const size = [data.length & 0xff, (data.length >> 8) & 0xff, (data.length >> 16) & 0xff, (data.length >> 24) & 0xff];
  return [...[...tag].map((char) => char.charCodeAt(0)), ...size, ...data, ...(data.length % 2 ? [0] : [])];
};
const vp8x = (flags: number): number[] => chunk("VP8X", [flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const alph = chunk("ALPH", [0x00, 0x00]);
const vp8 = chunk("VP8 ", [0x00, 0x00, 0x00, 0x00]);
const webp = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [...[..."WEBP"].map((char) => char.charCodeAt(0)), ...parts.flat()];
  const size = [body.length & 0xff, (body.length >> 8) & 0xff, (body.length >> 16) & 0xff, (body.length >> 24) & 0xff];
  return new Uint8Array([...[..."RIFF"].map((char) => char.charCodeAt(0)), ...size, ...body]);
};

describe('scanner WebP VP8X alpha flag (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a WebP whose VP8X alpha flag agrees with its chunks", () => {
    expect(wellFormedImage("a.webp", webp(vp8))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x(0x00), vp8))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x(0x10), alph, vp8))).toBe("webp");
    // Alpha may also live in a lossless bitstream, so the flag alone is fine.
    expect(wellFormedImage("a.webp", webp(vp8x(0x10), vp8))).toBe("webp");
  });
  it("rejects an ALPH chunk under a VP8X header with the alpha flag clear", () => {
    expect(wellFormedImage("a.webp", webp(vp8x(0x00), alph, vp8))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x(0x20), alph, vp8))).toBeNull();
    // ALPH outside the extended format, or trailing the bitstream.
    expect(wellFormedImage("a.webp", webp(vp8, alph))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x(0x10), vp8, alph))).toBeNull();
    // Animated frame carrying ALPH while the alpha flag is clear;
    // the same frame with the flag set is admitted.
    const anmfAlph = chunk("ANMF", [...new Array(16).fill(0), ...alph, ...vp8]);
    expect(wellFormedImage("a.webp", webp(vp8x(0x02), anmfAlph))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x(0x12), anmfAlph))).toBe("webp");
  });
});
