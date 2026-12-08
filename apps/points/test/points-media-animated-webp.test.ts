// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, mediaOf, noKind } from "../src/collect/evidence/media.ts";

function chunk(type: string, payload: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(8 + payload.length + (payload.length % 2));
  bytes.set([...type].map((character) => character.charCodeAt(0)), 0);
  new DataView(bytes.buffer).setUint32(4, payload.length, true);
  bytes.set(payload, 8);
  return bytes;
}

function animatedWebp(frameBytes: ReadonlyArray<number>): Uint8Array {
  const vp8x = new Uint8Array(10);
  vp8x[0] = 0x02;
  vp8x[4] = 639 & 0xff;
  vp8x[5] = (639 >> 8) & 0xff;
  vp8x[7] = 359 & 0xff;
  vp8x[8] = (359 >> 8) & 0xff;
  const chunks = [chunk("VP8X", vp8x), chunk("ANIM", new Uint8Array(6)), ...frameBytes.map((size) => chunk("ANMF", new Uint8Array(size).fill(7)))];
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

describe("animated WebP evidence media", () => {
  it("recognizes an animated WebP whose ANMF frames accumulate past the payload floor", () => {
    expect(mediaOf(animatedWebp([150, 150]), true)).toEqual({ kind: imageKind, width: 640, height: 360, checks: [] });
  });

  it("keeps an animated WebP under the payload floor unrecognized", () => {
    expect(mediaOf(animatedWebp([100, 100]), true).kind).toBe(noKind);
  });
});
