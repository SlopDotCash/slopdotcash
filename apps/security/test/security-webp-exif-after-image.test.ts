// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u24 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff];
const chunk = (tag: string, data: Uint8Array): Uint8Array => {
  const bytes = new Uint8Array(8 + data.length + (data.length % 2));
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode(tag), 0);
  view.setUint32(4, data.length, true);
  bytes.set(data, 8);
  return bytes;
};
const webp = (chunks: ReadonlyArray<Uint8Array>): Uint8Array => {
  const body = chunks.flatMap((part) => [...part]);
  const bytes = new Uint8Array(12 + body.length);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(bytes.buffer).setUint32(4, 4 + body.length, true);
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  bytes.set(body, 12);
  return bytes;
};
// Extended WebP chunk order is VP8X, [ICCP], [ANIM], [ALPH], the image data
// (VP8 / VP8L, or ANMF frames), then [EXIF], [XMP]: an EXIF chunk may only
// appear after the image data it describes.
const vp8x = chunk("VP8X", new Uint8Array([0x08, 0, 0, 0, ...u24(9), ...u24(7)]));
const exif = chunk("EXIF", new Uint8Array([0x49, 0x49, 0x2a, 0, 8, 0, 0, 0]));
const vp8l = chunk("VP8L", new Uint8Array([0x2f, 0, 0, 0, 0]));
const anim = chunk("ANIM", new Uint8Array(6));
const anmf = chunk(
  "ANMF",
  new Uint8Array([...u24(0), ...u24(0), ...u24(9), ...u24(7), ...u24(100), 0, ...vp8l]),
);

describe("WebP EXIF chunk placement", () => {
  it("admits an EXIF chunk after the image data", () => {
    expect(wellFormedImage("a.webp", webp([vp8x, vp8l, exif]))).toBe("webp");
    // In an animated WebP the EXIF chunk follows the ANMF frames.
    expect(wellFormedImage("a.webp", webp([vp8x, anim, anmf, exif]))).toBe("webp");
    // A still extended WebP without EXIF is unaffected.
    expect(wellFormedImage("a.webp", webp([vp8x, vp8l]))).toBe("webp");
  });

  it("rejects an EXIF chunk before any image data", () => {
    // EXIF immediately after VP8X, before the VP8L image chunk.
    expect(wellFormedImage("a.webp", webp([vp8x, exif, vp8l]))).toBeNull();
    // EXIF between ANIM and the first ANMF frame.
    expect(wellFormedImage("a.webp", webp([vp8x, anim, exif, anmf]))).toBeNull();
    // EXIF with no image data at all.
    expect(wellFormedImage("a.webp", webp([vp8x, exif]))).toBeNull();
  });
});
