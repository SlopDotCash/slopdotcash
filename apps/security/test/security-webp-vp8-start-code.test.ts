// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, data: Uint8Array): Uint8Array => {
  const header = new Uint8Array(8);
  header.set(new TextEncoder().encode(tag));
  new DataView(header.buffer).setUint32(4, data.length, true);
  return new Uint8Array([...header, ...data, ...(data.length % 2 ? [0] : [])]);
};
const webp = (...chunks: Uint8Array[]): Uint8Array => {
  const body = new Uint8Array(chunks.flatMap((part) => [...part]));
  const header = new Uint8Array(12);
  header.set(new TextEncoder().encode("RIFF"));
  new DataView(header.buffer).setUint32(4, 4 + body.length, true);
  header.set(new TextEncoder().encode("WEBP"), 8);
  return new Uint8Array([...header, ...body]);
};
// VP8 keyframe header: 3-byte frame tag, 9d 01 2a start code, scale/dimensions.
const keyframe = new Uint8Array([0x10, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0, 0, 0]);

describe('scanner WebP VP8 start code (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a lossy WebP as media only when its VP8 chunk carries the keyframe start code", () => {
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", keyframe)))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", new Uint8Array([0x10, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0]))))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", new Uint8Array(12))))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", keyframe.subarray(0, 6))))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", new Uint8Array(0))))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", new Uint8Array([0x11, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0, 0, 0]))))).toBeNull();
  });
});
