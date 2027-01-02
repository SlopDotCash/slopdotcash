// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A WebP file carries exactly one still-image bitstream chunk: "VP8 "
// (lossy) or "VP8L" (lossless), optionally preceded by a VP8X header.
// A second VP8 /VP8L chunk, same or mixed, is not a valid WebP file.
function chunk(tag: string, payload: ReadonlyArray<number>): number[] {
  const size = payload.length;
  const out = [...tag].map((c) => c.charCodeAt(0));
  out.push(size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, (size >> 24) & 0xff, ...payload);
  if (size % 2) out.push(0);
  return out;
}

const vp8 = chunk("VP8 ", [0x10, 0, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0, 0]);
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0, 0]);
const vp8x = chunk("VP8X", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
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

describe("webp duplicate image chunk", () => {
  it("accepts a single VP8 or VP8L image chunk", () => {
    expect(wellFormedImage("a.webp", webp(vp8))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8l))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, vp8))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, vp8l, exif))).toBe("webp");
  });

  it("rejects a second VP8 or VP8L image chunk", () => {
    expect(wellFormedImage("a.webp", webp(vp8, vp8))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8l, vp8l))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8, vp8l))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8l, vp8))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, vp8, vp8l))).toBeNull();
  });
});
