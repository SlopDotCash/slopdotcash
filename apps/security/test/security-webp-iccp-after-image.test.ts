// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, body: ReadonlyArray<number>): number[] => [
  ...new TextEncoder().encode(tag),
  body.length & 0xff,
  (body.length >> 8) & 0xff,
  (body.length >> 16) & 0xff,
  (body.length >> 24) & 0xff,
  ...body,
  ...(body.length % 2 ? [0] : []),
];
const VP8X = chunk("VP8X", [0x20, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const ICCP = chunk("ICCP", [1, 2, 3, 4]);
const VP8 = chunk("VP8 ", [0, 0, 0, 0]);
const ANIM = chunk("ANIM", [0, 0, 0, 0, 0, 0]);
const ANMF = chunk("ANMF", new Array<number>(16).fill(0));
const webp = (...parts: ReadonlyArray<number>[]): Uint8Array => {
  const body = [...new TextEncoder().encode("WEBP"), ...parts.flat()];
  return Uint8Array.from([
    ...new TextEncoder().encode("RIFF"),
    body.length & 0xff,
    (body.length >> 8) & 0xff,
    (body.length >> 16) & 0xff,
    (body.length >> 24) & 0xff,
    ...body,
  ]);
};

describe('scanner webp ICCP chunk order (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an extended webp as media only when its ICCP chunk immediately follows VP8X", () => {
    expect(wellFormedImage("x.webp", webp(VP8X, VP8))).toBe("webp");
    expect(wellFormedImage("x.webp", webp(VP8X, ICCP, VP8))).toBe("webp");
    expect(wellFormedImage("x.webp", webp(VP8X, VP8, ICCP))).toBeNull();
    expect(wellFormedImage("x.webp", webp(VP8X, ANIM, ICCP, ANMF))).toBeNull();
  });
});
