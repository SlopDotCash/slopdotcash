// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Animated WebP: VP8X canvas, an ANIM chunk, and one ANMF frame. The ANIM
// chunk data is fixed at 6 bytes (background colour, then loop count).
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => [
  ...[...tag].map((char) => char.charCodeAt(0)),
  data.length & 0xff, (data.length >> 8) & 0xff, 0, 0,
  ...data,
  ...(data.length % 2 ? [0] : []),
];
const webp = (animSize: number): Uint8Array => {
  const body = [
    0x57, 0x45, 0x42, 0x50, // WEBP
    ...chunk("VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    ...chunk("ANIM", Array.from({ length: animSize }, () => 0)),
    ...chunk("ANMF", Array.from({ length: 16 }, () => 0)),
  ];
  return new Uint8Array([0x52, 0x49, 0x46, 0x46, body.length & 0xff, (body.length >> 8) & 0xff, 0, 0, ...body]);
};

describe('scanner WebP ANIM chunk length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an animated WebP as media only when its ANIM chunk is the fixed six bytes", () => {
    expect(wellFormedImage("a.webp", webp(6))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(5))).toBeNull();
    expect(wellFormedImage("a.webp", webp(7))).toBeNull();
    expect(wellFormedImage("a.webp", webp(0))).toBeNull();
    expect(wellFormedImage("a.webp", webp(8))).toBeNull();
  });
});
