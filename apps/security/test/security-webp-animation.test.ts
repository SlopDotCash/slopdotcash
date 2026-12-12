// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, size: number): Uint8Array => {
  const data = new Uint8Array(size);
  const header = new Uint8Array([...new TextEncoder().encode(tag), size, 0, 0, 0]);
  return new Uint8Array([...header, ...data, ...(size % 2 ? [0] : [])]);
};
const webp = (...chunks: Uint8Array[]): Uint8Array => {
  const body = new Uint8Array([...new TextEncoder().encode("WEBP"), ...chunks.flatMap((part) => [...part])]);
  return new Uint8Array([...new TextEncoder().encode("RIFF"), body.length, 0, 0, 0, ...body]);
};
const vp8x = chunk("VP8X", 10);
const anim = chunk("ANIM", 6);
const anmf = chunk("ANMF", 16);
const vp8l = chunk("VP8L", 5);

describe('scanner WebP animation structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only when its frames belong to one still or one animation", () => {
    expect(wellFormedImage("a.webp", webp(vp8l))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf, anmf))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, anmf))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, vp8l, vp8l))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf, vp8l))).toBeNull();
  });
});
