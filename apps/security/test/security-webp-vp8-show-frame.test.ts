// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, payload: Uint8Array): Uint8Array => {
  const header = new Uint8Array(8);
  header.set(new TextEncoder().encode(tag));
  new DataView(header.buffer).setUint32(4, payload.length, true);
  return new Uint8Array([...header, ...payload, ...(payload.length % 2 ? [0] : [])]);
};
const webp = (...chunks: Uint8Array[]): Uint8Array => {
  const body = new Uint8Array(chunks.flatMap((part) => [...part]));
  const header = new Uint8Array(12);
  header.set(new TextEncoder().encode("RIFF"));
  new DataView(header.buffer).setUint32(4, body.length + 4, true);
  header.set(new TextEncoder().encode("WEBP"), 8);
  return new Uint8Array([...header, ...body]);
};
// VP8 uncompressed header: frame tag (bit 0 keyframe, bits 1-3 version,
// bit 4 show_frame), partition size, start code, scaled 1x1 dimensions.
const vp8 = (showFrame: boolean, version = 0): Uint8Array =>
  chunk("VP8 ", new Uint8Array([(showFrame ? 0x10 : 0) | (version << 1), 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0]));

describe('scanner WebP VP8 show_frame (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a lossy WebP as media only when its VP8 frame is shown", () => {
    for (const version of [0, 1, 2, 3]) {
      expect(wellFormedImage("a.webp", webp(vp8(true, version)))).toBe("webp");
      expect(wellFormedImage("a.webp", webp(vp8(false, version)))).toBeNull();
    }
    const vp8x = chunk("VP8X", new Uint8Array(10));
    expect(wellFormedImage("a.webp", webp(vp8x, vp8(true)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, vp8(false)))).toBeNull();
  });
});
