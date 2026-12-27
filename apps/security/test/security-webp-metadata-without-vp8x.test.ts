// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal WebP files. The WebP container specification puts the EXIF, XMP
// and ICCP metadata chunks only in the extended format, which is announced
// by a leading VP8X chunk; a simple VP8/VP8L file holds no metadata chunk.
const le32 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff];
const tag = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const chunk = (name: string, payload: number[]): number[] => [...tag(name), ...le32(payload.length), ...payload, ...(payload.length % 2 ? [0] : [])];
const webp = (chunks: number[][]): Uint8Array => {
  const body = [...tag("WEBP"), ...chunks.flat()];
  return new Uint8Array([...tag("RIFF"), ...le32(body.length), ...body]);
};
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0, 0]);
const vp8x = chunk("VP8X", [0x2c, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

describe('scanner WebP metadata chunks without VP8X (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only when metadata chunks sit in the extended format", () => {
    expect(wellFormedImage("a.webp", webp([vp8l]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8x, vp8l, chunk("EXIF", [1, 2, 3, 4])]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8l, chunk("EXIF", [1, 2, 3, 4])]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8l, chunk("XMP ", [1, 2, 3, 4])]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8l, chunk("ICCP", [1, 2, 3, 4])]))).toBeNull();
  });
});
