// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function chunk(tag: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + body.length + (body.length % 2));
  out.set(new TextEncoder().encode(tag), 0);
  new DataView(out.buffer).setUint32(4, body.length, true);
  out.set(body, 8);
  return out;
}

function webp(...chunks: Uint8Array[]): Uint8Array {
  const body = chunks.reduce((total, part) => total + part.length, 0);
  const out = new Uint8Array(12 + body);
  out.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(out.buffer).setUint32(4, 4 + body, true);
  out.set(new TextEncoder().encode("WEBP"), 8);
  let offset = 12;
  for (const part of chunks) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const vp8 = chunk("VP8 ", new Uint8Array([0x10, 0x00, 0x00, 0x00]));
const vp8l = chunk("VP8L", new Uint8Array([0x2f, 0x00, 0x00, 0x00, 0x00]));
const vp8x = chunk("VP8X", new Uint8Array(10));
const anmf = chunk("ANMF", new Uint8Array(16));

describe("security webp duplicate still image", () => {
  it("accepts one still image or animated frames", () => {
    expect(wellFormedImage("a.webp", webp(vp8))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, vp8l))).toBe("webp");
    expect(wellFormedImage("a.webp", webp(vp8x, anmf, anmf))).toBe("webp");
  });

  it("rejects a second still image chunk or a still mixed with frames", () => {
    expect(wellFormedImage("a.webp", webp(vp8, vp8l))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8, vp8))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, vp8, vp8l))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, vp8, anmf))).toBeNull();
    expect(wellFormedImage("a.webp", webp(vp8x, anmf, vp8l))).toBeNull();
  });
});
