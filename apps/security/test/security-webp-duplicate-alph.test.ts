// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The WebP container specification allows at most one ALPH chunk in a still image.
const uint32le = (value: number): number[] => [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => [
  ...[...tag].map((char) => char.charCodeAt(0)),
  ...uint32le(data.length),
  ...data,
  ...(data.length % 2 === 1 ? [0] : []),
];
// VP8X: alpha flag set, reserved bytes, canvas width-1 and height-1 (24-bit each).
const vp8x = chunk("VP8X", [0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
// ALPH: one header byte (no compression, no filtering) for a 1x1 canvas.
const alph = chunk("ALPH", [0]);
const vp8 = chunk("VP8 ", [0x10, 0x00, 0x00, 0x9d, 0x01, 0x2a, 0x01, 0x00, 0x01, 0x00]);
const webp = (...middle: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [...[...("WEBP")].map((char) => char.charCodeAt(0)), ...vp8x, ...middle.flat(), ...vp8];
  return new Uint8Array([...[...("RIFF")].map((char) => char.charCodeAt(0)), ...uint32le(body.length), ...body]);
};

describe('scanner WebP duplicate ALPH (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a WebP with no ALPH or a single ALPH", () => {
    expect(wellFormedImage("a.webp", webp())).toBe("webp");
    expect(wellFormedImage("a.webp", webp(alph))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(chunk("ICCP", [0]), alph))).toBe("webp");
  });
  it("rejects a WebP carrying two ALPH chunks", () => {
    expect(wellFormedImage("a.webp", webp(alph, alph))).toBeNull();
    expect(wellFormedImage("a.webp", webp(alph, chunk("ICCP", [0]), alph))).toBeNull();
  });
});
