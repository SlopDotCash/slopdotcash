// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, mediaOf, noKind } from "../src/collect/evidence/media.ts";

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)));
  return bytes;
}

function png(colorType: number, beforeIdat: Uint8Array[], afterIdat: Uint8Array[] = []): Uint8Array {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 640);
  view.setUint32(4, 360);
  ihdr.set([8, colorType, 0, 0, 0], 8);
  const parts = [
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk("IHDR", ihdr),
    ...beforeIdat,
    chunk("IDAT", new Uint8Array(300).fill(7)),
    ...afterIdat,
    chunk("IEND", new Uint8Array(0)),
  ];
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

const palette = chunk("PLTE", Uint8Array.of(255, 0, 0));

describe('PNG palette chunk (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("refuses a palette PNG with no PLTE, or with PLTE only after IDAT", () => {
    expect(mediaOf(png(3, []), true).kind).toBe(noKind);
    expect(mediaOf(png(3, [], [palette]), true).kind).toBe(noKind);
    expect(mediaOf(png(3, [palette]), true).kind).toBe(imageKind);
  });

  it("refuses PLTE on grayscale images and a malformed or repeated PLTE, but keeps it optional for truecolor", () => {
    expect(mediaOf(png(0, [palette]), true).kind).toBe(noKind);
    expect(mediaOf(png(4, [palette]), true).kind).toBe(noKind);
    expect(mediaOf(png(3, [chunk("PLTE", new Uint8Array(4))]), true).kind).toBe(noKind);
    expect(mediaOf(png(3, [palette, palette]), true).kind).toBe(noKind);
    expect(mediaOf(png(2, [palette]), true).kind).toBe(imageKind);
    expect(mediaOf(png(2, []), true).kind).toBe(imageKind);
  });
});
