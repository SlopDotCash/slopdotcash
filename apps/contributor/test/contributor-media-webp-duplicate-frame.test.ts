// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

function chunk(type: string, payload: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(8 + payload.length + (payload.length % 2));
  bytes.set([...type].map((character) => character.charCodeAt(0)), 0);
  new DataView(bytes.buffer).setUint32(4, payload.length, true);
  bytes.set(payload, 8);
  return bytes;
}

function webp(chunks: ReadonlyArray<Uint8Array>): Uint8Array {
  const bodyLength = chunks.reduce((total, part) => total + part.length, 0);
  const bytes = new Uint8Array(12 + bodyLength);
  bytes.set([..."RIFF"].map((character) => character.charCodeAt(0)), 0);
  new DataView(bytes.buffer).setUint32(4, 4 + bodyLength, true);
  bytes.set([..."WEBP"].map((character) => character.charCodeAt(0)), 8);
  let offset = 12;
  for (const part of chunks) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function vp8(width: number, height: number): Uint8Array {
  const payload = new Uint8Array(300);
  payload[3] = 0x9d;
  payload[4] = 0x01;
  payload[5] = 0x2a;
  payload[6] = width & 0xff;
  payload[7] = (width >> 8) & 0x3f;
  payload[8] = height & 0xff;
  payload[9] = (height >> 8) & 0x3f;
  return chunk("VP8 ", payload);
}

function anmf(): Uint8Array {
  return chunk("ANMF", new Uint8Array(300));
}

function vp8x(width: number, height: number): Uint8Array {
  const payload = new Uint8Array(10);
  payload[4] = (width - 1) & 0xff;
  payload[5] = ((width - 1) >> 8) & 0xff;
  payload[6] = ((width - 1) >> 16) & 0xff;
  payload[7] = (height - 1) & 0xff;
  payload[8] = ((height - 1) >> 8) & 0xff;
  payload[9] = ((height - 1) >> 16) & 0xff;
  return chunk("VP8X", payload);
}

describe('WebP frame chunks (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
  it("accepts one frame under its canvas and refuses a second frame or a trailing canvas", () => {
    expect(mediaKind(webp([vp8x(640, 360), vp8(640, 360)]), true)).toBe("image");
    expect(mediaKind(webp([vp8(320, 180), vp8(4000, 3000)]), true)).toBeNull();
    expect(mediaKind(webp([vp8(320, 180), vp8x(4000, 3000)]), true)).toBeNull();
    expect(mediaKind(webp([vp8x(640, 360), vp8x(4000, 3000), vp8(640, 360)]), true)).toBeNull();
    expect(mediaKind(webp([vp8x(640, 360), anmf(), vp8(4000, 3000)]), true)).toBeNull();
  });
});
