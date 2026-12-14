// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, mediaOf, noKind } from "../src/collect/evidence/media.ts";

function chunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(8 + data.length + (data.length % 2));
  bytes.set(new TextEncoder().encode(type), 0);
  new DataView(bytes.buffer).setUint32(4, data.length, true);
  bytes.set(data, 8);
  return bytes;
}

function vp8x(width: number, height: number): Uint8Array {
  const data = new Uint8Array(10);
  const put = (at: number, value: number) => { data[at] = value & 0xff; data[at + 1] = (value >> 8) & 0xff; data[at + 2] = (value >> 16) & 0xff; };
  put(4, width - 1);
  put(7, height - 1);
  return chunk("VP8X", data);
}

function vp8l(width: number, height: number): Uint8Array {
  const data = new Uint8Array(300);
  data[0] = 0x2f;
  new DataView(data.buffer).setUint32(1, (width - 1) | ((height - 1) << 14), true);
  return chunk("VP8L", data);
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

describe('WebP canvas dimensions (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("requires the still image to match the VP8X canvas", () => {
    expect(mediaOf(webp([vp8x(640, 360), vp8l(640, 360)]), true ).kind).toBe(imageKind);
    expect(mediaOf(webp([vp8l(640, 360)]), true ).kind).toBe(imageKind);
    expect(mediaOf(webp([vp8x(640, 360), vp8l(320, 180)]), true).kind).toBe(noKind);
    expect(mediaOf(webp([vp8x(320, 180), vp8l(640, 360)]), true).kind).toBe(noKind);
  });
});
