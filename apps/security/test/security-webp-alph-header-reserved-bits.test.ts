// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, data: number[]): number[] => [
  ...new TextEncoder().encode(tag),
  data.length & 0xff,
  (data.length >>> 8) & 0xff,
  (data.length >>> 16) & 0xff,
  (data.length >>> 24) & 0xff,
  ...data,
  ...(data.length % 2 === 1 ? [0] : []),
];
const webp = (alphHeader: number | null): Uint8Array => {
  const body = [
    ...new TextEncoder().encode("WEBP"),
    ...chunk("VP8X", [0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    ...(alphHeader === null ? [] : chunk("ALPH", [alphHeader, 0xaa, 0xbb, 0xcc])),
    ...chunk("VP8 ", [0x10, 0, 0, 0x9d, 0x01, 0x2a, 1, 0, 1, 0]),
  ];
  const riffSize = body.length;
  return new Uint8Array([
    ...new TextEncoder().encode("RIFF"),
    riffSize & 0xff,
    (riffSize >>> 8) & 0xff,
    (riffSize >>> 16) & 0xff,
    (riffSize >>> 24) & 0xff,
    ...body,
  ]);
};

describe('scanner WebP ALPH header reserved bits (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebP as media only when the ALPH header keeps its two reserved bits zero", () => {
    expect(wellFormedImage("a.webp", webp(null))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(0x00))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(0x01))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(0x0c))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(0x10))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(0x40))).toBeNull();
    expect(wellFormedImage("a.webp", webp(0x80))).toBeNull();
    expect(wellFormedImage("a.webp", webp(0xc0))).toBeNull();
    expect(wellFormedImage("a.webp", webp(0x41))).toBeNull();
  });
});
