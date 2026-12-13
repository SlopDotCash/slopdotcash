// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const pngSignature = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  for (let index = 0; index < 4; index += 1) bytes[4 + index] = type.charCodeAt(index);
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

function png(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const all = [pngSignature, ihdrChunk(), ...parts, pngChunk("IEND", new Uint8Array(0))];
  const bytes = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of all) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

const idat = pngChunk("IDAT", new Uint8Array(300).fill(0x5a));
const gama = pngChunk("gAMA", Uint8Array.from([0, 0, 0xb1, 0x8f]));
const plte = pngChunk("PLTE", Uint8Array.from([0, 0, 0, 255, 255, 255]));
const phys = pngChunk("pHYs", Uint8Array.from([0, 0, 0x0e, 0xc4, 0, 0, 0x0e, 0xc4, 1]));
const text = pngChunk("tEXt", Uint8Array.from([0x6b, 0, 0x76]));
const bkgd = pngChunk("bKGD", Uint8Array.from([0, 0, 0, 0, 0, 0]));
const trns = pngChunk("tRNS", Uint8Array.from([0]));

describe('PNG chunk order (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("refuses a header chunk that follows the first IDAT, and keeps it before IDAT", () => {
    expect(wellFormedImage("evidence.png", png([gama, idat]))).toBe("png");
    expect(wellFormedImage("evidence.png", png([idat, text]))).toBe("png");
    expect(wellFormedImage("evidence.png", png([idat, gama]))).toBe(null);
    expect(wellFormedImage("evidence.png", png([idat, plte]))).toBe(null);
    expect(wellFormedImage("evidence.png", png([plte, trns, idat]))).toBe("png");
    expect(wellFormedImage("evidence.png", png([idat, trns]))).toBe(null);
    expect(wellFormedImage("evidence.png", png([plte, gama, idat]))).toBe(null);
    expect(wellFormedImage("evidence.png", png([bkgd, plte, idat]))).toBe(null);
    expect(wellFormedImage("evidence.png", png([gama, plte, bkgd, idat]))).toBe("png");
    expect(wellFormedImage("evidence.png", png([idat, phys]))).toBe(null);
  });
});
