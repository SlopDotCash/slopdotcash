// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const chunk = (tag: string, payload: number[]): number[] => {
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, payload.length, true);
  return [...new TextEncoder().encode(tag), ...size, ...payload, ...(payload.length % 2 ? [0] : [])];
};
const webp = (...chunks: number[][]): Uint8Array => {
  const body = [...new TextEncoder().encode("WEBP"), ...chunks.flat()];
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, body.length, true);
  return Uint8Array.from([...new TextEncoder().encode("RIFF"), ...size, ...body]);
};
const vp8x = chunk("VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

describe('empty webp image chunk (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a webp as media only when a VP8L chunk holds its five-byte header", () => {
    expect(wellFormedImage("a.webp", webp(chunk("VP8L", [])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8L", [0x2f])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8L", [0x2f, 0, 0, 0, 0])))).toBe("webp");
  });

  it("lists a webp as media only when a VP8 chunk holds its ten-byte frame header", () => {
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", [])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a, 0x01, 0, 0x01])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(chunk("VP8 ", [0, 0, 0, 0x9d, 0x01, 0x2a, 0x01, 0, 0x01, 0])))).toBe("webp");
  });

  it("lists an animated webp as media only when an ANMF chunk holds its sixteen-byte frame header", () => {
    expect(wellFormedImage("a.webp", webp(vp8x, chunk("ANMF", [])))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, chunk("ANMF", new Array<number>(15).fill(0))))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, chunk("ANMF", new Array<number>(16).fill(0))))).toBe("webp");
  });
});
