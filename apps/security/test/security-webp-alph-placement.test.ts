// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// In an extended WebP file the ALPH chunk carries the alpha plane for the
// lossy VP8 bitstream: it appears at most once, after VP8X and immediately
// before the VP8 chunk, and only when the VP8X alpha flag (0x10) is set.
// It is not valid after the image chunk, alongside a
// lossless VP8L chunk (which carries its own alpha), or in a simple file
// without VP8X.
function chunk(tag: string, payload: ReadonlyArray<number>): number[] {
  const size = payload.length;
  const out = [...tag].map((c) => c.charCodeAt(0));
  out.push(size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, (size >> 24) & 0xff, ...payload);
  if (size % 2) out.push(0);
  return out;
}

const vp8 = chunk("VP8 ", [0x10, 0, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0, 0]);
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0, 0]);
const vp8xAlpha = chunk("VP8X", [0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const vp8xIccAlpha = chunk("VP8X", [0x30, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const vp8x = chunk("VP8X", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const alph = chunk("ALPH", [1, 0, 0, 0]);
const iccp = chunk("ICCP", [1, 2, 3, 4]);
const exif = chunk("EXIF", [1, 2, 3, 4]);

function webp(...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array {
  const body = [..."WEBP"].map((c) => c.charCodeAt(0)).concat(...chunks);
  const riffSize = body.length;
  return new Uint8Array(
    [..."RIFF"].map((c) => c.charCodeAt(0)).concat(
      [riffSize & 0xff, (riffSize >> 8) & 0xff, (riffSize >> 16) & 0xff, (riffSize >> 24) & 0xff],
      body,
    ),
  );
}

describe("webp alph chunk placement", () => {
  it("accepts ALPH immediately before the VP8 chunk in an extended file", () => {
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, alph, vp8))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8xIccAlpha, iccp, alph, vp8))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, vp8))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8l))).toBe("webp");
  });

  it("rejects ALPH anywhere else", () => {
    expect(wellFormedImage("a.webp", webp(vp8, alph))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, vp8, alph))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, alph, vp8l))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, alph, alph, vp8))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, alph, exif, vp8))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAlpha, alph))).toBeNull();
    // VP8X flags 0x00 declare no alpha, so an ALPH plane contradicts the header.
    expect(wellFormedImage("a.webp", webp(vp8x, alph, vp8))).toBeNull();
  });
});
