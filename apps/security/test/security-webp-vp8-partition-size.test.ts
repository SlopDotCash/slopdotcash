// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function chunk(tag: string, data: ReadonlyArray<number>): number[] {
  const out = [...tag].map((char) => char.charCodeAt(0));
  out.push(data.length & 0xff, (data.length >> 8) & 0xff, (data.length >> 16) & 0xff, (data.length >> 24) & 0xff, ...data);
  if (data.length % 2 === 1) out.push(0);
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

// A VP8 keyframe opens with a 3-byte frame tag whose bits 5..23 hold the
// 19-bit size of the first data partition, counted from after the 10-byte
// uncompressed header (frame tag, start code, scaling and dimensions), so
// that size can never exceed the bytes left in the VP8 chunk.
function vp8(partitionSize: number, payloadLength: number): number[] {
  const frameTag = (partitionSize << 5) | 0x10;
  return chunk("VP8 ", [
    frameTag & 0xff,
    (frameTag >> 8) & 0xff,
    (frameTag >> 16) & 0xff,
    0x9d,
    0x01,
    0x2a,
    1,
    0,
    1,
    0,
    ...Array.from({ length: payloadLength }, () => 0),
  ]);
}

const vp8x = chunk("VP8X", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

describe('scanner WebP VP8 partition size (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only when the VP8 first partition fits inside its chunk", () => {
    expect(wellFormedImage("a.webp", webp(vp8(4, 4)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8(2, 4)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8(0, 0)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8(5, 4)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8(0x7ffff, 4)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8(1, 0)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, vp8(4, 4)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, vp8(9, 4)))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8L", [0x2f, 0, 0, 0, 0, 0])))).toBe("webp");
    // A VP8 chunk shorter than the 10-byte keyframe header holds no frame
    // tag at all, so it cannot be a decodable image.
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", [])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", [0x10, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, chunk("VP8 ", [])))).toBeNull();
  });
});
