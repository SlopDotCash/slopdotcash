// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The WebP RIFF container pads every odd-sized chunk with a single byte
// whose value is 0; the padding byte is not part of the chunk data.
function chunk(tag: string, data: ReadonlyArray<number>, pad = 0): number[] {
  const out = [...tag].map((char) => char.charCodeAt(0));
  out.push(data.length & 0xff, (data.length >> 8) & 0xff, (data.length >> 16) & 0xff, (data.length >> 24) & 0xff, ...data);
  if (data.length % 2 === 1) out.push(pad);
  return out;
}

function webp(...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array {
  const body = chunks.flat();
  const riffSize = 4 + body.length;
  return new Uint8Array([
    ..."RIFF".split("").map((char) => char.charCodeAt(0)),
    riffSize & 0xff,
    (riffSize >> 8) & 0xff,
    (riffSize >> 16) & 0xff,
    (riffSize >> 24) & 0xff,
    ..."WEBP".split("").map((char) => char.charCodeAt(0)),
    ...body,
  ]);
}

const vp8l5 = (pad: number) => chunk("VP8L", [0x2f, 0, 0, 0, 0], pad);
const vp8l6 = chunk("VP8L", [0x2f, 0, 0, 0, 0, 0]);
const vp8x = chunk("VP8X", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

describe('scanner WebP RIFF pad byte (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only when every odd-sized chunk is padded with a zero byte", () => {
    expect(wellFormedImage("a.webp", webp(vp8l5(0)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8l5(0xff)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8l5(0x01)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8l6))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, vp8l5(0), chunk("EXIF", [0x49, 0x49, 0x2a], 0)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, vp8l5(0), chunk("EXIF", [0x49, 0x49, 0x2a], 0x80)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8l6, chunk("ABCD", [1, 2, 3], 0)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8l6, chunk("ABCD", [1, 2, 3], 0x7f)))).toBeNull();
  });
});
