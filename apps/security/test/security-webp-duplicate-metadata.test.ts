// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const enc = (text: string): number[] => [...new TextEncoder().encode(text)];
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => {
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, data.length, true);
  return [...enc(tag), ...size, ...data, ...(data.length % 2 ? [0] : [])];
};
const webp = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [...enc("WEBP"), ...chunks.flat()];
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, body.length, true);
  return new Uint8Array([...enc("RIFF"), ...size, ...body]);
};
const vp8x = chunk("VP8X", [0x2c, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0, 0]);
const iccp = chunk("ICCP", enc("icc"));
const exif = chunk("EXIF", enc("exif"));
const xmp = chunk("XMP ", enc("<x/>"));

describe('scanner WebP metadata chunks (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only when it carries at most one ICCP, EXIF and XMP chunk", () => {
    expect(wellFormedImage("a.webp", webp(vp8l))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, iccp, vp8l, exif, xmp))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8l, exif))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8l, exif, exif))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8l, xmp, xmp))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, iccp, iccp, vp8l))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8l, exif, xmp, exif))).toBeNull();
  });
});
