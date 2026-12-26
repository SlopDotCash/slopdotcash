// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Animated WebP: an ANMF chunk is a sixteen-byte frame header followed by
// frame-data sub-chunks holding exactly one VP8/VP8L bitstream (an ALPH
// sub-chunk may precede it). A header alone carries no frame image.
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => [
  ...[...tag].map((char) => char.charCodeAt(0)),
  data.length & 0xff, (data.length >> 8) & 0xff, 0, 0,
  ...data,
  ...(data.length % 2 ? [0] : []),
];
const webp = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [0x57, 0x45, 0x42, 0x50, ...chunks.flat()]; // WEBP
  return new Uint8Array([0x52, 0x49, 0x46, 0x46, body.length & 0xff, (body.length >> 8) & 0xff, 0, 0, ...body]);
};
const vp8x = chunk("VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const anim = chunk("ANIM", [0, 0, 0, 0, 0, 0]);
const header = Array.from({ length: 16 }, () => 0);
const anmf = (...subs: ReadonlyArray<ReadonlyArray<number>>): number[] => chunk("ANMF", [...header, ...subs.flat()]);
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0, 0]);
const vp8 = chunk("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0]);
const alph = chunk("ALPH", [0, 0]);
const emptyVp8l = chunk("VP8L", []);
const shortVp8l = chunk("VP8L", [0x2f, 0, 0, 0]);
const unsignedVp8l = chunk("VP8L", [0, 0, 0, 0, 0]);
const emptyVp8 = chunk("VP8 ", []);
const shortVp8 = chunk("VP8 ", [0, 0]);
const overrun = [...[..."VP8L"].map((char) => char.charCodeAt(0)), 200, 0, 0, 0, 0x2f, 0, 0, 0, 0, 0];

describe('scanner WebP ANMF frame bitstream (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an animated WebP as media only when each ANMF frame holds one bitstream", () => {
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf(vp8l)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf(vp8l), anmf(vp8)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf(alph, vp8)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf()))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf(alph)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf(vp8l, vp8)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim, chunk("ANMF", [...header, ...overrun])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf(emptyVp8l)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf(shortVp8l)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf(unsignedVp8l)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf(emptyVp8)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf(shortVp8)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf(alph, emptyVp8l)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8l))).toBe("webp");
  });
});
