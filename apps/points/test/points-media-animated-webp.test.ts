// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, mediaOf, noKind } from "../src/collect/evidence/media.ts";

function webpChunk(tag: string, payload: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(8 + payload.length + (payload.length % 2));
  chunk.set(new TextEncoder().encode(tag), 0);
  new DataView(chunk.buffer).setUint32(4, payload.length, true);
  chunk.set(payload, 8);
  return chunk;
}

function vp8xChunk(width: number, height: number): Uint8Array {
  const payload = new Uint8Array(10);
  payload[0] = 0x02;
  payload[4] = (width - 1) & 0xff;
  payload[5] = ((width - 1) >> 8) & 0xff;
  payload[6] = ((width - 1) >> 16) & 0xff;
  payload[7] = (height - 1) & 0xff;
  payload[8] = ((height - 1) >> 8) & 0xff;
  payload[9] = ((height - 1) >> 16) & 0xff;
  return webpChunk("VP8X", payload);
}

function webpDocument(...chunks: Uint8Array[]): Uint8Array {
  const bodyLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const document = new Uint8Array(12 + bodyLength);
  document.set(new TextEncoder().encode("RIFF"), 0);
  new DataView(document.buffer).setUint32(4, 4 + bodyLength, true);
  document.set(new TextEncoder().encode("WEBP"), 8);
  let offset = 12;
  for (const chunk of chunks) {
    document.set(chunk, offset);
    offset += chunk.length;
  }
  return document;
}

function anmfChunk(payloadBytes: number): Uint8Array {
  return webpChunk("ANMF", new Uint8Array(payloadBytes).fill(1));
}

function vp8lChunk(payloadBytes: number): Uint8Array {
  const payload = new Uint8Array(payloadBytes).fill(1);
  payload[0] = 0x2f;
  const bits = 319 + (239 << 14);
  new DataView(payload.buffer).setUint32(1, bits, true);
  return webpChunk("VP8L", payload);
}

describe("animated WebP evidence", () => {
  it("recognizes an ANMF frame payload as image evidence", () => {
    const document = webpDocument(vp8xChunk(320, 240), anmfChunk(300));
    expect(mediaOf(document, true).kind).toBe(imageKind);
  });

  it("accumulates ANMF frame payloads and recognizes a ranged prefix", () => {
    const accumulated = webpDocument(vp8xChunk(320, 240), anmfChunk(110), anmfChunk(110), anmfChunk(110));
    expect(mediaOf(accumulated, true).kind).toBe(imageKind);
    const document = webpDocument(vp8xChunk(320, 240), anmfChunk(300));
    expect(mediaOf(document.subarray(0, document.length - 20), false).kind).toBe(imageKind);
  });

  it("rejects insufficient, header-only, and mixed small frame payloads", () => {
    expect(mediaOf(webpDocument(vp8xChunk(320, 240), anmfChunk(100)), true).kind).toBe(noKind);
    expect(mediaOf(webpDocument(vp8xChunk(320, 240), anmfChunk(16)), true).kind).toBe(noKind);
    expect(mediaOf(webpDocument(vp8xChunk(320, 240), vp8lChunk(100), anmfChunk(150)), true).kind).toBe(noKind);
    expect(mediaOf(webpDocument(vp8xChunk(320, 240), ...Array.from({ length: 16 }, () => anmfChunk(16))), true).kind).toBe(noKind);
  });
});
