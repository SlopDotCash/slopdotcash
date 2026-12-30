// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WebP container specification, ALPH chunk): in an extended
// WebP file the ALPH chunk contains the alpha data, starting with a one-byte
// alpha header. An ALPH chunk with no bytes carries neither the header nor
// any alpha data, so it is not a well-formed WebP. A WebP with no ALPH chunk
// is unchanged.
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
// ALPH carrying data: the one-byte alpha header (no compression/filtering)
// followed by alpha bytes.
const alph = chunk("ALPH", [0x00, 0xff, 0xff, 0xff]);
const alphEmpty = chunk("ALPH", []);
// VP8 lossy bitstream: keyframe tag, start code, 1x1 dimensions.
const vp8 = chunk("VP8 ", [0x10, 0x00, 0x00, 0x9d, 0x01, 0x2a, 0x01, 0x00, 0x01, 0x00]);
const webp = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [...ascii("WEBP"), ...chunks.flatMap((part) => [...part])];
  return new Uint8Array([...ascii("RIFF"), ...le32(body.length), ...body]);
};

describe("scanner WebP empty ALPH chunk (WebP container spec: ALPH contains the alpha data) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an extended WebP whose ALPH carries alpha data", () => {
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, alph, vp8))).toBe("webp");
  });
  it("admits a WebP with no ALPH unchanged", () => {
    expect(wellFormedImage("a.webp", webp(vp8))).toBe("webp");
  });
  it("rejects an extended WebP carrying an empty ALPH", () => {
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, alphEmpty, vp8))).toBeNull();
  });
});
