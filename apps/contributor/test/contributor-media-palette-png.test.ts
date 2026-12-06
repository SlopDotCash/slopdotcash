// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";
import { crc32 } from "../src/render/archive.ts";

function chunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set([...type].map((character) => character.charCodeAt(0)), 4);
  bytes.set(data, 8);
  view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)));
  return bytes;
}

function palettePng(withPalette: boolean): Uint8Array {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 640);
  view.setUint32(4, 360);
  ihdr[8] = 8;
  ihdr[9] = 3;
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    ...(withPalette ? [chunk("PLTE", new Uint8Array([0, 0, 0, 255, 255, 255]))] : []),
    chunk("IDAT", new Uint8Array(300).fill(7)),
    chunk("IEND", new Uint8Array(0)),
  ];
  const bytes = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

describe("palette PNG media kind", () => {
  it("rejects a colour-type-3 PNG with no PLTE chunk before IDAT and accepts one with a palette", () => {
    expect(mediaKind(palettePng(false), true)).toBeNull();
    expect(mediaKind(palettePng(true), true)).toBe("image");
  });
});
