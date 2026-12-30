// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WebP container specification, ALPH chunk): the first byte of
// an ALPH chunk packs a 2-bit filter method and a 2-bit compression method.
// The compression method is 0 (no compression) or 1 (WebP lossless
// compression); the other two values are reserved, so an alpha bitstream
// declaring one of them cannot be decoded as written and such a file is not
// a well-formed WebP. Compression methods 0 and 1 remain well-formed.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const le32 = (value: number): number[] => [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => [
  ...ascii(tag),
  ...le32(data.length),
  ...data,
  ...(data.length % 2 === 1 ? [0] : []),
];
// VP8X: alpha flag set, reserved zero, 1x1 canvas (width-1 and height-1 are 0).
const vp8xAlpha = chunk("VP8X", [0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
// ALPH header byte: filter method in bits 0-1, compression method in bits 2-3.
const alph = (header: number): number[] => chunk("ALPH", [header, 0]);
// VP8 lossy keyframe: frame tag, start code, and 1x1 dimensions.
const vp8 = chunk("VP8 ", [0x10, 0, 0, 0x9d, 0x01, 0x2a, 0x01, 0, 0x01, 0]);
const webp = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [...ascii("WEBP"), ...chunks.flatMap((part) => [...part])];
  return new Uint8Array([...ascii("RIFF"), ...le32(body.length), ...body]);
};

describe("scanner WebP ALPH compression method is 0 or 1 (WebP container spec: ALPH compression method, other values reserved) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an extended WebP whose ALPH declares compression method 0 or 1", () => {
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, alph(0x00), vp8))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, alph(0x07), vp8))).toBe("webp");
  });

  it("admits a WebP with no ALPH unchanged", () => {
    expect(wellFormedImage("a.webp", webp(vp8))).toBe("webp");
  });

  it("rejects an extended WebP whose ALPH declares a reserved compression method", () => {
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, alph(0x08), vp8))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, alph(0x0d), vp8))).toBeNull();
  });
});
