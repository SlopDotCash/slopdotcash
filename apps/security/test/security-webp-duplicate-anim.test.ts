// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The WebP specification allows at most one ANIM chunk per file.
const uint32le = (value: number): number[] => [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => [
  ...[...tag].map((char) => char.charCodeAt(0)),
  ...uint32le(data.length),
  ...data,
  ...(data.length % 2 ? [0] : []),
];
// VP8X: animation flag set, 1x1 canvas (stored minus one).
const vp8x = chunk("VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
// ANIM: background colour (4 bytes) + loop count (2 bytes).
const anim = (loops: number): number[] => chunk("ANIM", [0, 0, 0, 0xff, loops & 0xff, (loops >>> 8) & 0xff]);
// ANMF: 16-byte frame header.
const anmf = chunk("ANMF", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0, 0, 0]);
const webp = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [..."WEBP"].map((char) => char.charCodeAt(0)).concat(...chunks);
  return new Uint8Array([...[... "RIFF"].map((char) => char.charCodeAt(0)), ...uint32le(body.length), ...body]);
};

describe('scanner WebP duplicate ANIM (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a WebP with no ANIM or a single ANIM", () => {
    expect(wellFormedImage("a.webp", webp(chunk("VP8X", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), chunk("VP8L", [0x2f, 0, 0, 0, 0])))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, anim(0), anmf))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, chunk("XMP ", [60, 120]), anim(3), anmf))).toBe("webp");
  });
  it("rejects a WebP carrying two ANIM chunks", () => {
    expect(wellFormedImage("a.webp", webp(vp8x, anim(0), anim(3), anmf))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim(0), chunk("XMP ", [60, 120]), anim(0), anmf))).toBeNull();
  });
});
