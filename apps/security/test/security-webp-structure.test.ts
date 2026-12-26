// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, payload: ReadonlyArray<number>): number[] => [
  ...new TextEncoder().encode(tag),
  payload.length, 0, 0, 0,
  ...payload,
  ...(payload.length % 2 ? [0] : []),
];

const webp = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = chunks.flat();
  return new Uint8Array([
    ...new TextEncoder().encode("RIFF"),
    body.length + 4, 0, 0, 0,
    ...new TextEncoder().encode("WEBP"),
    ...body,
  ]);
};

const vp8x = chunk("VP8X", [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const vp8xAnim = chunk("VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0]);
const vp8 = chunk("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a]);
const anim = chunk("ANIM", [0, 0, 0, 0, 0, 0]);
const anmf = chunk("ANMF", [...new Array<number>(16).fill(0), ...chunk("VP8L", [0x2f, 0, 0, 0])]);

describe('scanner WebP structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only for one still image or ANIM-led frames, not both", () => {
    expect(wellFormedImage("a.webp", webp(vp8l))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, vp8))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8xAnim, anim, anmf, anmf))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8l, vp8l))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8, vp8l))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAnim, anmf))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAnim, anim, vp8l))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAnim, vp8l, anim, anmf))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAnim, anim, anim, anmf))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anim, anmf))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAnim, vp8))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAnim, chunk("ANIM", [0, 0, 0]), anmf))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAnim, anim, chunk("ANMF", new Array<number>(16).fill(0))))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8xAnim, anim, chunk("ANMF", [0, 0, 0])))).toBeNull();
  });
});
