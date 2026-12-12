// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, noKind, pngMedia } from "../src/collect/evidence/media.ts";
import { crc32 } from "node:zlib";

const pngSignature = Uint8Array.from([0x89, 0x50, 0x4e, 0x67, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index += 1) {
    bytes[4 + index] = type.charCodeAt(index);
  }
  bytes.set(data, 8);
  view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)));
  return bytes;
}

function ihdrChunk(): Uint8Array {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, 640);
  view.setUint32(4, 360);
  data[8] = 8;
  data[9] = 6;
  return pngChunk("IHDR", data);
}

function concatBytes(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

describe('PNG IDAT ordering (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("accepts consecutive IDAT chunks and metadata after them, but refuses an IDAT after an intervening chunk", () => {
    const iend = pngChunk("IEND", new Uint8Array(0));
    const text = pngChunk("tEXt", Uint8Array.from([107, 0, 118]));
    const consecutive = concatBytes([pngSignature, ihdrChunk(), pngChunk("IDAT", new Uint8Array(300).fill(1)), pngChunk("IDAT", new Uint8Array(300).fill(2)), text, iend]);
    expect(pngMedia(consecutive, true).kind).toBe(imageKind);
    const intervening = concatBytes([pngSignature, ihdrChunk(), pngChunk("IDAT", new Uint8Array(300).fill(1)), text, pngChunk("IDAT", new Uint8Array(300).fill(2)), iend]);
    expect(pngMedia(intervening, true).kind).toBe(noKind);
    expect(pngMedia(intervening.subarray(0, intervening.length - 20), false).kind).toBe(noKind);
  });
});
