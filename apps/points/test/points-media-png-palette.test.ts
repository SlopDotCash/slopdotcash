// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { imageKind, mediaOf, noKind } from "../src/collect/evidence/media.ts";

const pngSignature = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set([...type].map((character) => character.charCodeAt(0)), 4);
  bytes.set(data, 8);
  view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)));
  return bytes;
}

function ihdrChunk(colorType: number, bitDepth = 8): Uint8Array {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, 640);
  view.setUint32(4, 360);
  data[8] = bitDepth;
  data[9] = colorType;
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

const idat = pngChunk("IDAT", new Uint8Array(300).fill(0x5a));
const iend = pngChunk("IEND", new Uint8Array(0));
const plte = pngChunk("PLTE", Uint8Array.from([0, 0, 0, 255, 255, 255]));

describe('PNG palette media kind (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("accepts an indexed PNG only with one palette before its image data", () => {
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(3), plte, idat, iend]), true).kind).toBe(imageKind);
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(3), idat, iend]), true).kind).toBe(noKind);
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(3), idat, plte, iend]), true).kind).toBe(noKind);
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(3), plte, plte, idat, iend]), true).kind).toBe(noKind);
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(3), pngChunk("PLTE", new Uint8Array(4)), idat, iend]), true).kind).toBe(noKind);
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(3, 1), pngChunk("PLTE", new Uint8Array(9)), idat, iend]), true).kind).toBe(noKind);
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(0), plte, idat, iend]), true).kind).toBe(noKind);
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(6), idat, iend]), true).kind).toBe(imageKind);
  });

  it("refuses ranged prefixes the whole file would refuse (complete=false)", () => {
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(3), idat.subarray(0, 268)]), false).kind).toBe(noKind);
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(3), plte, idat, plte.subarray(0, 10)]), false).kind).toBe(noKind);
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(6), idat, plte.subarray(0, 10)]), false).kind).toBe(noKind);
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(0), idat, plte.subarray(0, 10)]), false).kind).toBe(noKind);
    expect(mediaOf(concatBytes([pngSignature, ihdrChunk(3), plte, idat.subarray(0, 268)]), false).kind).toBe(imageKind);
  });
});
