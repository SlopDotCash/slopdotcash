// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, data: number[]): number[] => [
  ...new TextEncoder().encode(tag),
  data.length & 0xff, (data.length >> 8) & 0xff, (data.length >> 16) & 0xff, (data.length >> 24) & 0xff,
  ...data,
  ...(data.length % 2 ? [0] : []),
];
const vp8x = (flags: number): number[] => chunk("VP8X", [flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0, 0]);
const exif = chunk("EXIF", [0x49, 0x49, 0x2a, 0]);
const xmp = chunk("XMP ", [0x3c, 0x78, 0x3e, 0x20]);
const webp = (flags: number, meta: number[][]): Uint8Array => {
  const body = [...vp8x(flags), ...vp8l, ...meta.flat()];
  const size = 4 + body.length;
  return new Uint8Array([
    ...new TextEncoder().encode("RIFF"),
    size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, (size >> 24) & 0xff,
    ...new TextEncoder().encode("WEBP"),
    ...body,
  ]);
};

describe('scanner WebP VP8X metadata flags (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only when its VP8X EXIF/XMP flags match the metadata chunks present", () => {
    expect(wellFormedImage("a.webp", webp(0x00, []))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(0x08, [exif]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(0x04, [xmp]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(0x0c, [exif, xmp]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(0x08, []))).toBeNull();
    expect(wellFormedImage("a.webp", webp(0x00, [exif]))).toBeNull();
    expect(wellFormedImage("a.webp", webp(0x04, []))).toBeNull();
    expect(wellFormedImage("a.webp", webp(0x00, [xmp]))).toBeNull();
    expect(wellFormedImage("a.webp", webp(0x0c, [exif]))).toBeNull();
    expect(wellFormedImage("a.webp", webp(0x08, [xmp]))).toBeNull();
  });
});
