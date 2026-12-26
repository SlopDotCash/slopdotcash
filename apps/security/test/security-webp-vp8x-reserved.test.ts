// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, payload: ReadonlyArray<number>): number[] => [
  ...new TextEncoder().encode(tag),
  payload.length, 0, 0, 0,
  ...payload,
  ...(payload.length % 2 ? [0] : []),
];
const webp = (chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [...new TextEncoder().encode("WEBP"), ...chunks.flat()];
  return new Uint8Array([...new TextEncoder().encode("RIFF"), body.length, 0, 0, 0, ...body]);
};
const vp8x = (flags: number, reserved: ReadonlyArray<number>): number[] =>
  chunk("VP8X", [flags, ...reserved, 0, 0, 0, 0, 0, 0]);
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0, 0]);

describe('scanner WebP VP8X reserved fields (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only when its VP8X reserved flag bits and bytes are zero", () => {
    expect(wellFormedImage("a.webp", webp([vp8x(0x10, [0, 0, 0]), vp8l]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8l]))).toBe("webp");
    expect(wellFormedImage("a.webp", webp([vp8x(0x80, [0, 0, 0]), vp8l]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(0x01, [0, 0, 0]), vp8l]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(0, [1, 0, 0]), vp8l]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(0, [0, 0, 0xff]), vp8l]))).toBeNull();
  });

  it("does not list a WebP whose only image chunk is an ANMF shorter than its 16-byte frame header", () => {
    const anmf = (size: number): number[] => chunk("ANMF", Array.from({ length: size }, () => 0));
    expect(wellFormedImage("a.webp", webp([vp8x(0x02, [0, 0, 0]), anmf(0)]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(0x02, [0, 0, 0]), anmf(15)]))).toBeNull();
    expect(wellFormedImage("a.webp", webp([vp8x(0x02, [0, 0, 0]), anmf(16)]))).toBe("webp");
  });
});
