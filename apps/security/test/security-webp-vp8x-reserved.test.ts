// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const encoder = new TextEncoder();

function riff(...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array {
  const body = [...encoder.encode("WEBP"), ...chunks.flat()];
  return Uint8Array.from([...encoder.encode("RIFF"), body.length & 0xff, (body.length >> 8) & 0xff, (body.length >> 16) & 0xff, (body.length >> 24) & 0xff, ...body]);
}

function wchunk(tag: string, data: ReadonlyArray<number>): number[] {
  const pad = data.length % 2 ? [0] : [];
  return [...encoder.encode(tag), data.length & 0xff, (data.length >> 8) & 0xff, (data.length >> 16) & 0xff, (data.length >> 24) & 0xff, ...data, ...pad];
}

const vp8l = wchunk("VP8L", [0x2f, 0, 0, 0]);
const vp8x = (flag: number, reserved: ReadonlyArray<number> = [0, 0, 0]) => wchunk("VP8X", [flag, ...reserved, 0, 0, 0, 0, 0, 0]);

describe('WebP VP8X reserved fields (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("requires the VP8X reserved flag bits and reserved bytes to be zero", () => {
    expect(wellFormedImage("photo.webp", riff(vp8x(0x10), vp8l))).toBe("webp");
    expect(wellFormedImage("photo.webp", riff(vp8x(0x3e), vp8l))).toBe("webp");
    expect(wellFormedImage("photo.webp", riff(vp8x(0x40), vp8l))).toBeNull();
    expect(wellFormedImage("photo.webp", riff(vp8x(0x01), vp8l))).toBeNull();
    expect(wellFormedImage("photo.webp", riff(vp8x(0x10, [7, 0, 0]), vp8l))).toBeNull();
    expect(wellFormedImage("photo.webp", riff(vp8x(0x10, [0, 7, 0]), vp8l))).toBeNull();
    expect(wellFormedImage("photo.webp", riff(vp8x(0x10, [0, 0, 7]), vp8l))).toBeNull();
  });
});
