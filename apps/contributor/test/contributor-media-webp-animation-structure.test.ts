// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

function chunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(8 + data.length + (data.length % 2));
  bytes.set(new TextEncoder().encode(type), 0);
  new DataView(bytes.buffer).setUint32(4, data.length, true);
  bytes.set(data, 8);
  return bytes;
}

function webp(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const body = new Uint8Array(4 + parts.reduce((sum, part) => sum + part.length, 0));
  body.set(new TextEncoder().encode("WEBP"), 0);
  let offset = 4;
  for (const part of parts) { body.set(part, offset); offset += part.length; }
  const bytes = new Uint8Array(8 + body.length);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(bytes.buffer).setUint32(4, body.length, true);
  bytes.set(body, 8);
  return bytes;
}

function vp8l(): Uint8Array {
  const data = new Uint8Array(300);
  data[0] = 0x2f;
  new DataView(data.buffer).setUint32(1, 639 | (359 << 14), true);
  return chunk("VP8L", data);
}

function vp8x(flag = 0x02): Uint8Array {
  const data = new Uint8Array(10);
  data[0] = flag;
  data[4] = 639 & 0xff;
  data[5] = (639 >> 8) & 0xff;
  data[7] = 359 & 0xff;
  data[8] = (359 >> 8) & 0xff;
  return chunk("VP8X", data);
}

const anim = chunk("ANIM", new Uint8Array(6));
const anmf = chunk("ANMF", new Uint8Array(300).fill(7));

describe('WebP animation structure (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
  it("requires the animation flag and exactly one six-byte ANIM before the frames", () => {
    expect(mediaKind(webp([vp8x(), anim, anmf]), true)).toBe("image");
    expect(mediaKind(webp([vp8x(), anmf]), true)).toBeNull();
    expect(mediaKind(webp([vp8x(0), anim, anmf]), true)).toBeNull();
    expect(mediaKind(webp([vp8x(), anim, anim, anmf]), true)).toBeNull();
    expect(mediaKind(webp([vp8x(), chunk("ANIM", new Uint8Array(3)), anmf]), true)).toBeNull();
    expect(mediaKind(webp([vp8x(), anmf, anim]), true)).toBeNull();
    expect(mediaKind(webp([vp8x(), vp8l()]), true)).toBeNull();
    expect(mediaKind(webp([vp8x(), anim, chunk("ANMF", new Uint8Array(400).fill(7))]).subarray(0, 352), false)).toBe("image");
  });
});
