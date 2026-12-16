// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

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

function png(bitDepth: number, colorType: number, extra: Uint8Array): Uint8Array {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 640);
  view.setUint32(4, 360);
  ihdr.set([bitDepth, colorType, 0, 0, 0], 8);
  const parts = [Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), chunk("IHDR", ihdr), extra, chunk("IDAT", new Uint8Array(300).fill(7)), chunk("IEND", new Uint8Array(0))];
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

describe('PNG palette (spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority")', () => {
  it("requires a PLTE before IDAT for indexed colour, sized to the bit depth", () => {
    expect(mediaKind(png(8, 3, new Uint8Array(0)), true)).toBeNull();
    expect(mediaKind(png(8, 3, chunk("PLTE", new Uint8Array(3))), true)).toBe("image");
    expect(mediaKind(png(1, 3, chunk("PLTE", new Uint8Array(9))), true)).toBeNull();
    expect(mediaKind(png(8, 3, chunk("PLTE", new Uint8Array(4))), true)).toBeNull();
    expect(mediaKind(png(8, 0, chunk("PLTE", new Uint8Array(3))), true)).toBeNull();
    expect(mediaKind(png(8, 2, new Uint8Array(0)), true)).toBe("image");
  });
});
