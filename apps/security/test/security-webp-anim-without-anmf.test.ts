// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WebP Container Specification, ANIM/ANMF chunks): an ANIM
// chunk declares an animated WebP image, and each animation frame is carried
// by an ANMF chunk; an animated image must contain at least one ANMF frame.
// A file carrying ANIM but no ANMF frame is not a well-formed animated WebP,
// whether its image data is a still VP8 chunk or it has no VP8X header.
// A still WebP with no ANIM chunk is unchanged.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const le32 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => [
  ...ascii(tag),
  ...le32(data.length),
  ...data,
  ...(data.length % 2 === 1 ? [0] : []),
];
// VP8X: animation flag (0x02), reserved bytes, 1x1 canvas (width-1, height-1).
const vp8x = chunk("VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
// ANIM: background colour (4 bytes) + loop count (2 bytes).
const anim = chunk("ANIM", [0, 0, 0, 0, 0, 0]);
// ANMF: 16-byte frame header; the frame bitstream follows inside the chunk.
const anmf = chunk("ANMF", [...Array.from({ length: 16 }, () => 0), ...chunk("VP8 ", [0, 0, 0])]);
const vp8 = chunk("VP8 ", [0, 0, 0]);
const webp = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [...ascii("WEBP"), ...chunks.flatMap((part) => [...part])];
  return new Uint8Array([...ascii("RIFF"), ...le32(body.length), ...body]);
};

describe("scanner WebP ANIM declares frames an ANMF chunk must carry (WebP Container Specification: an animated image contains at least one ANMF frame) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an animated WebP whose ANIM is followed by an ANMF frame, and a still WebP with no ANIM", () => {
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, vp8))).toBe("webp");
  });
  it("rejects a WebP carrying ANIM but no ANMF frame", () => {
    expect(wellFormedImage("a.webp", webp(vp8x, anim, vp8))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8, anim))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim))).toBeNull();
  });
});
