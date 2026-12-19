// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, data: ReadonlyArray<number>): number[] => [
  ...new TextEncoder().encode(tag),
  data.length & 0xff,
  (data.length >> 8) & 0xff,
  (data.length >> 16) & 0xff,
  (data.length >> 24) & 0xff,
  ...data,
  ...(data.length % 2 === 1 ? [0] : []),
];
const webp = (...chunks: ReadonlyArray<number>[]): Uint8Array => {
  const body = chunks.flat();
  const riffSize = 4 + body.length;
  return new Uint8Array([
    ...new TextEncoder().encode("RIFF"),
    riffSize & 0xff,
    (riffSize >> 8) & 0xff,
    (riffSize >> 16) & 0xff,
    (riffSize >> 24) & 0xff,
    ...new TextEncoder().encode("WEBP"),
    ...body,
  ]);
};
const vp8x = chunk("VP8X", [0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

describe('scanner WebP image chunk (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only when its image chunk carries image data", () => {
    expect(wellFormedImage("a.webp", webp(chunk("VP8L", [0x2f, 0, 0])))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, chunk("VP8 ", [0x9d, 0x01])))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", [])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8L", [])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8L", [0x00, 0, 0])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, chunk("ANMF", [])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, chunk("ANMF", [0, 0, 0])))).toBeNull();
  });
});
