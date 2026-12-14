// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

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

function png(colorType: number, bitDepth: number, extra: Uint8Array = new Uint8Array(0), afterIdat: Uint8Array = new Uint8Array(0)): Uint8Array {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 640);
  view.setUint32(4, 360);
  ihdr.set([bitDepth, colorType, 0, 0, 0], 8);
  return joined([
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk("IHDR", ihdr),
    extra,
    chunk("IDAT", new Uint8Array(32).fill(7)),
    afterIdat,
    chunk("IEND", new Uint8Array(0)),
  ]);
}

function plte(entries: number): Uint8Array {
  return chunk("PLTE", new Uint8Array(entries * 3));
}

describe('PNG palette chunk (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("requires a single well-formed PLTE before IDAT, required for colour type 3 and forbidden for 0 and 4", () => {
    expect(wellFormedImage("image.png", png(2, 8))).toBe("png");
    expect(wellFormedImage("image.png", png(2, 8, plte(2)))).toBe("png");
    expect(wellFormedImage("image.png", png(6, 8, plte(2)))).toBe("png");
    expect(wellFormedImage("image.png", png(3, 8, plte(1)))).toBe("png");
    expect(wellFormedImage("image.png", png(3, 2, plte(4)))).toBe("png");
    expect(wellFormedImage("image.png", png(3, 8, plte(256)))).toBe("png");
    expect(wellFormedImage("image.png", png(2, 8, chunk("PLTE", new Uint8Array(4))))).toBeNull();
    expect(wellFormedImage("image.png", png(2, 8, chunk("PLTE", new Uint8Array(0))))).toBeNull();
    expect(wellFormedImage("image.png", png(2, 8, plte(257)))).toBeNull();
    expect(wellFormedImage("image.png", png(3, 2, plte(5)))).toBeNull();
    expect(wellFormedImage("image.png", png(0, 8, plte(2)))).toBeNull();
    expect(wellFormedImage("image.png", png(4, 8, plte(2)))).toBeNull();
    expect(wellFormedImage("image.png", png(2, 8, joined([plte(2), plte(2)])))).toBeNull();
    expect(wellFormedImage("image.png", png(2, 8, new Uint8Array(0), plte(2)))).toBeNull();
    expect(wellFormedImage("image.png", png(3, 8))).toBeNull();
  });
});
