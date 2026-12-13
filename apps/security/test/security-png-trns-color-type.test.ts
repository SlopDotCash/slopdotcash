// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set([...type].map((character) => character.charCodeAt(0)), 4);
  bytes.set(data, 8);
  view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)));
  return bytes;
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

function png(colorType: number, extra: ReadonlyArray<Uint8Array>): Uint8Array {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, 320);
  view.setUint32(4, 180);
  header[8] = 8;
  header[9] = colorType;
  return concatBytes([
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    ...extra,
    chunk("IDAT", new Uint8Array(300).fill(0x55)),
    chunk("IEND", new Uint8Array(0)),
  ]);
}

const palette = chunk("PLTE", new Uint8Array(6));
const trns = (size: number) => chunk("tRNS", new Uint8Array(size));

describe("PNG tRNS chunk and color type (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("accepts a tRNS chunk that fits the color type and refuses one that does not", () => {
    expect(wellFormedImage("evidence.png", png(0, [trns(2)]))).toBe("png");
    expect(wellFormedImage("evidence.png", png(2, [trns(6)]))).toBe("png");
    expect(wellFormedImage("evidence.png", png(3, [palette, trns(2)]))).toBe("png");
    expect(wellFormedImage("evidence.png", png(4, []))).toBe("png");
    expect(wellFormedImage("evidence.png", png(6, []))).toBe("png");
    expect(wellFormedImage("evidence.png", png(6, [trns(6)]))).toBe(null);
    expect(wellFormedImage("evidence.png", png(4, [trns(2)]))).toBe(null);
    expect(wellFormedImage("evidence.png", png(0, [trns(6)]))).toBe(null);
    expect(wellFormedImage("evidence.png", png(0, [trns(0)]))).toBe(null);
    expect(wellFormedImage("evidence.png", png(2, [trns(2)]))).toBe(null);
    expect(wellFormedImage("evidence.png", png(3, [palette, trns(3)]))).toBe(null);
    expect(wellFormedImage("evidence.png", png(3, [palette, trns(0)]))).toBe(null);
    expect(wellFormedImage("evidence.png", png(3, [trns(2), palette]))).toBe(null);
    expect(wellFormedImage("evidence.png", png(3, [trns(2)]))).toBe(null);
  });
});
