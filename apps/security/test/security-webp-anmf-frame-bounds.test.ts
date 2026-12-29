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
// Extended WebP: the VP8X canvas is 10x8. An ANMF frame header stores its
// origin divided by two and its width/height minus one, and the frame
// rectangle it declares must lie inside that canvas.
const vp8x = chunk("VP8X", new Uint8Array([0x02, 0, 0, 0, ...u24(9), ...u24(7)]));
const anim = chunk("ANIM", new Uint8Array(6));
const anmf = (storedX: number, storedY: number, width: number, height: number): Uint8Array =>
  chunk(
    "ANMF",
    new Uint8Array([
      ...u24(storedX),
      ...u24(storedY),
      ...u24(width - 1),
      ...u24(height - 1),
      ...u24(100),
      0,
      ...chunk("VP8L", new Uint8Array([0x2f, 0, 0, 0, 0])),
    ]),
  );
const animated = (...frames: ReadonlyArray<Uint8Array>): Uint8Array => webp([vp8x, anim, ...frames]);

describe("WebP ANMF frame bounds", () => {
  it("admits frames that lie inside the VP8X canvas", () => {
    // A frame covering the whole 10x8 canvas.
    expect(wellFormedImage("a.webp", animated(anmf(0, 0, 10, 8)))).toBe("webp");
    // Stored origin (2, 1) is pixel (4, 2); a 6x6 frame ends exactly on
    // the canvas edges (4 + 6 = 10, 2 + 6 = 8).
    expect(wellFormedImage("a.webp", animated(anmf(2, 1, 6, 6)))).toBe("webp");
    // A still extended WebP has no ANMF frame to bound.
    expect(wellFormedImage("a.webp", webp([vp8x, chunk("VP8 ", new Uint8Array(10))]))).toBe("webp");
  });

  it("rejects a frame rectangle that extends past the canvas", () => {
    // Pixel origin (4, 2) with width 7 reaches x = 11, past the 10-wide canvas.
    expect(wellFormedImage("a.webp", animated(anmf(2, 1, 7, 6)))).toBeNull();
    // Height 9 from y = 0 reaches past the 8-high canvas.
    expect(wellFormedImage("a.webp", animated(anmf(0, 0, 10, 9)))).toBeNull();
    // Stored x = 5 is pixel x = 10, already outside the canvas.
    expect(wellFormedImage("a.webp", animated(anmf(5, 0, 1, 1)))).toBeNull();
    // Truncated ANMF chunks must not skip the check: size 0, a
    // 12-byte partial header, and a 16-byte header with no
    // frame-data subchunk are all rejected.
    expect(wellFormedImage("a.webp", animated(chunk("ANMF", new Uint8Array(0))))).toBeNull();
    expect(
      wellFormedImage("a.webp", animated(chunk("ANMF", new Uint8Array([...u24(100), ...u24(0), ...u24(0), ...u24(0)])))),
    ).toBeNull();
    expect(
      wellFormedImage(
        "a.webp",
        animated(chunk("ANMF", new Uint8Array([...u24(0), ...u24(0), ...u24(9), ...u24(7), ...u24(100), 0]))),
      ),
    ).toBeNull();
    // A later frame is bounded too, even when the first frame fits.
    expect(wellFormedImage("a.webp", animated(anmf(0, 0, 10, 8), anmf(0, 4, 1, 1)))).toBeNull();
  });
});
