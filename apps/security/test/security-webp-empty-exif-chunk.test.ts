// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WebP container specification, EXIF chunk): in an extended
// WebP file the EXIF chunk contains the Exif metadata. An EXIF chunk with no
// bytes contains no metadata at all, so it is not a well-formed WebP. A WebP
// with no EXIF chunk is unchanged.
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
// VP8X: EXIF flag set, reserved zero, 1x1 canvas (width-1 and height-1 are 0).
const vp8xExif = chunk("VP8X", [0x08, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
// EXIF carrying metadata: a minimal TIFF header ("II", 42, IFD offset 8).
const exif = chunk("EXIF", [0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
const exifEmpty = chunk("EXIF", []);
// VP8L: 0x2f signature plus packed 1x1 dimensions.
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0, 0]);
const webp = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [...ascii("WEBP"), ...chunks.flatMap((part) => [...part])];
  return new Uint8Array([...ascii("RIFF"), ...le32(body.length), ...body]);
};

describe("scanner WebP empty EXIF chunk (WebP container spec: EXIF contains the Exif metadata) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an extended WebP whose EXIF carries metadata", () => {
    expect(wellFormedImage("a.webp", webp(vp8xExif, vp8l, exif))).toBe("webp");
  });
  it("admits a WebP with no EXIF unchanged", () => {
    expect(wellFormedImage("a.webp", webp(vp8l))).toBe("webp");
  });
  it("rejects an extended WebP carrying an empty EXIF", () => {
    expect(wellFormedImage("a.webp", webp(vp8xExif, vp8l, exifEmpty))).toBeNull();
  });
});
