// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Extended WebP: the VP8X feature byte's animation bit (0x02) declares
// whether the file carries ANIM/ANMF animation chunks or a still image.
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => [
  ...[...tag].map((char) => char.charCodeAt(0)),
  data.length & 0xff, (data.length >> 8) & 0xff, 0, 0,
  ...data,
  ...(data.length % 2 ? [0] : []),
];
const webp = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [0x57, 0x45, 0x42, 0x50, ...chunks.flat()]; // WEBP
  return new Uint8Array([0x52, 0x49, 0x46, 0x46, body.length & 0xff, (body.length >> 8) & 0xff, 0, 0, ...body]);
};
const vp8x = (flags: number): number[] => chunk("VP8X", [flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const anim = chunk("ANIM", [0, 0, 0, 0, 0, 0]);
const anmf = chunk("ANMF", Array.from({ length: 16 }, () => 0));
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0, 0]);

describe('scanner WebP VP8X animation flag (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an extended WebP as media only when its animation flag agrees with its chunks", () => {
    expect(wellFormedImage("a.webp", webp(vp8x(0x02), anim, anmf))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x(0x00), anim, anmf))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x(0x02), vp8l))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x(0x00), vp8l))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8l))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x(0x12), anim, anmf))).toBe("webp");
  });
});
