// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, payload: Uint8Array): Uint8Array => {
  const header = new Uint8Array(8);
  header.set(new TextEncoder().encode(tag));
  new DataView(header.buffer).setUint32(4, payload.length, true);
  return new Uint8Array([...header, ...payload, ...(payload.length % 2 ? [0] : [])]);
};
const webp = (...chunks: Uint8Array[]): Uint8Array => {
  const body = new Uint8Array(chunks.flatMap((part) => [...part]));
  const header = new Uint8Array(12);
  header.set(new TextEncoder().encode("RIFF"));
  new DataView(header.buffer).setUint32(4, body.length + 4, true);
  header.set(new TextEncoder().encode("WEBP"), 8);
  return new Uint8Array([...header, ...body]);
};
// VP8X with the animation flag set and a 1x1 canvas; ANIM carries the
// background colour and loop count; each ANMF is a 16-byte frame header
// followed by a 1x1 VP8L bitstream chunk.
const vp8x = chunk("VP8X", new Uint8Array([0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
const anim = chunk("ANIM", new Uint8Array(6));
const anmf = chunk("ANMF", new Uint8Array([...new Uint8Array(16), ...chunk("VP8L", new Uint8Array([0x2f, 0, 0, 0, 0]))]));

describe('scanner WebP ANMF without ANIM (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an animated WebP as media only when an ANIM chunk precedes its frames", () => {
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf, anmf))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, anmf))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anmf, anim))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anmf, anmf))).toBeNull();
    // An ANIM chunk is exactly 6 bytes (background colour + loop count);
    // an empty or short ANIM cannot make the frames conforming.
    expect(wellFormedImage("a.webp", webp(vp8x, chunk("ANIM", new Uint8Array(0)), anmf))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, chunk("ANIM", new Uint8Array(5)), anmf))).toBeNull();
    // ANMF frames also require the VP8X animation flag (0x02) to be set.
    const vp8xNoAnim = chunk("VP8X", new Uint8Array([0x00, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    expect(wellFormedImage("a.webp", webp(vp8xNoAnim, anim, anmf))).toBeNull();
  });
});
