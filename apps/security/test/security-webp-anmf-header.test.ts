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

const vp8x = wchunk("VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const anim = wchunk("ANIM", [0, 0, 0, 0, 0, 0]);
const anmf = (size: number) => wchunk("ANMF", new Array<number>(size).fill(0));

describe('WebP ANMF frame header (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("requires an ANMF chunk to carry its 16-byte frame header", () => {
    const frame = (sub: number[]) => wchunk("ANMF", [...new Array<number>(16).fill(0), ...sub]);
    expect(wellFormedImage("photo.webp", riff(vp8x, anim, frame(wchunk("VP8 ", [1, 2]))))).toBe("webp");
    expect(wellFormedImage("photo.webp", riff(vp8x, anim, frame(wchunk("ALPH", [1, 2]))))).toBeNull();
    expect(wellFormedImage("photo.webp", riff(vp8x, anim, anmf(16)))).toBeNull();
    expect(wellFormedImage("photo.webp", riff(vp8x, anim, anmf(0)))).toBeNull();
    expect(wellFormedImage("photo.webp", riff(vp8x, anim, anmf(8)))).toBeNull();
    expect(wellFormedImage("photo.webp", riff(vp8x, anim, anmf(15)))).toBeNull();
  });
});
