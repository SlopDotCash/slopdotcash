// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Animated WebP: an ANMF frame header is sixteen bytes (frame X, Y,
// width-1, height-1 and duration as 24-bit fields) ending in a flags
// byte. The low two flag bits are the disposal and blending methods;
// the upper six bits are reserved and must be zero.
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => [
  ...[...tag].map((char) => char.charCodeAt(0)),
  data.length & 0xff,
  (data.length >> 8) & 0xff,
  0,
  0,
  ...data,
  ...(data.length % 2 ? [0] : []),
];
const webp = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [0x57, 0x45, 0x42, 0x50, ...chunks.flat()]; // WEBP
  return new Uint8Array([0x52, 0x49, 0x46, 0x46, body.length & 0xff, (body.length >> 8) & 0xff, 0, 0, ...body]);
};
const vp8x = chunk("VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const anim = chunk("ANIM", [0, 0, 0, 0, 0, 0]);
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0, 0]);
const anmf = (flags: number): number[] =>
  chunk("ANMF", [...Array.from({ length: 15 }, () => 0), flags, ...vp8l]);
const animated = (...flags: ReadonlyArray<number>): Uint8Array =>
  webp(vp8x, anim, ...flags.map(anmf));

describe('scanner WebP ANMF reserved flag bits (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an animated WebP as media only when ANMF reserved flag bits are zero", () => {
    expect(wellFormedImage("a.webp", animated(0x00))).toBe("webp");
    expect(wellFormedImage("a.webp", animated(0x01))).toBe("webp");
    expect(wellFormedImage("a.webp", animated(0x02))).toBe("webp");
    expect(wellFormedImage("a.webp", animated(0x03))).toBe("webp");
    expect(wellFormedImage("a.webp", animated(0x00, 0x03))).toBe("webp");
    expect(wellFormedImage("a.webp", animated(0x04))).toBeNull();
    expect(wellFormedImage("a.webp", animated(0x80))).toBeNull();
    expect(wellFormedImage("a.webp", animated(0xff))).toBeNull();
    expect(wellFormedImage("a.webp", animated(0x00, 0x40))).toBeNull();
  });
});
