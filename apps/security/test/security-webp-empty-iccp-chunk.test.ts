// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WebP container specification, ICCP chunk): in an extended
// WebP file the ICCP chunk contains the ICC profile. An ICCP chunk with no
// bytes contains no profile at all, so it is not a well-formed WebP. A WebP
// with no ICCP chunk is unchanged.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const le32 = (value: number): number[] => [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => [
  ...ascii(tag),
  ...le32(data.length),
  ...data,
  ...(data.length % 2 === 1 ? [0] : []),
];
// VP8X: ICC flag set, reserved zero, 1x1 canvas (width-1 and height-1 are 0).
const vp8xIcc = chunk("VP8X", [0x20, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
// ICCP carrying a profile payload (an ICC profile header alone is 128 bytes).
const iccp = chunk("ICCP", new Array<number>(128).fill(0));
const iccpEmpty = chunk("ICCP", []);
// VP8L: 0x2f signature plus packed 1x1 dimensions.
const vp8l = chunk("VP8L", [0x2f, 0, 0, 0, 0]);
const webp = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = [...ascii("WEBP"), ...chunks.flatMap((part) => [...part])];
  return new Uint8Array([...ascii("RIFF"), ...le32(body.length), ...body]);
};

describe("scanner WebP empty ICCP chunk (WebP container spec: ICCP contains the ICC profile) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an extended WebP whose ICCP carries a profile", () => {
    expect(wellFormedImage("a.webp", webp(vp8xIcc, iccp, vp8l))).toBe("webp");
  });
  it("admits a WebP with no ICCP unchanged", () => {
    expect(wellFormedImage("a.webp", webp(vp8l))).toBe("webp");
  });
  it("rejects an extended WebP carrying an empty ICCP", () => {
    expect(wellFormedImage("a.webp", webp(vp8xIcc, iccpEmpty, vp8l))).toBeNull();
  });
});
