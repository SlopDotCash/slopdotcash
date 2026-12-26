// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, payload: ReadonlyArray<number>): number[] => [
  ...new TextEncoder().encode(tag),
  payload.length, 0, 0, 0,
  ...payload,
  ...(payload.length % 2 ? [0] : []),
];
const webp = (chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [...new TextEncoder().encode("WEBP"), ...chunks.flat()];
  return new Uint8Array([...new TextEncoder().encode("RIFF"), body.length, 0, 0, 0, ...body]);
};
const vp8x = chunk("VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const anim = chunk("ANIM", [0, 0, 0, 0, 0, 0]);
const anmf = (size: number): number[] => chunk("ANMF", Array.from({ length: size }, () => 0));

describe('scanner WebP ANMF frame header (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an animated WebP as media only when each ANMF chunk carries its sixteen-byte frame header", () => {
    expect(wellFormedImage("a.webp", webp([vp8x, anim, anmf(16)]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([chunk("VP8L", [0x2f, 0, 0, 0, 0])]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8x, anim, anmf(0)]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x, anim, anmf(8)]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x, anim, anmf(15)]))).toBeNull();
  });
});
