// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(bytes: Uint8Array): number { let crc = 0xffffffff; for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
const pngSignature = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function pngChunk(type: string, data: Uint8Array): Uint8Array { const bytes = new Uint8Array(12 + data.length); const view = new DataView(bytes.buffer); view.setUint32(0, data.length); for (let i = 0; i < 4; i += 1) bytes[4 + i] = type.charCodeAt(i); bytes.set(data, 8); view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length))); return bytes; }
function ihdrChunk(colorType: number): Uint8Array { const data = new Uint8Array(13); const view = new DataView(data.buffer); view.setUint32(0, 640); view.setUint32(4, 360); data[8] = 8; data[9] = colorType; return pngChunk("IHDR", data); }
function png(colorType: number, parts: ReadonlyArray<Uint8Array>): Uint8Array { const all = [pngSignature, ihdrChunk(colorType), ...parts, pngChunk("IEND", new Uint8Array(0))]; const bytes = new Uint8Array(all.reduce((s, p) => s + p.length, 0)); let o = 0; for (const part of all) { bytes.set(part, o); o += part.length; } return bytes; }
const idat = pngChunk("IDAT", new Uint8Array(300).fill(0x5a));
const plte = pngChunk("PLTE", Uint8Array.from([0, 0, 0, 255, 255, 255]));
const hist = pngChunk("hIST", Uint8Array.from([0, 1, 0, 2]));
describe('PNG sBIT/bKGD/hIST size (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => { it("refuses a colour-type chunk whose size does not fit the IHDR colour type or PLTE", () => {
  expect(wellFormedImage("evidence.png", png(6, [pngChunk("sBIT", Uint8Array.from([8,8,8,8])), pngChunk("bKGD", new Uint8Array(6)), plte, hist, idat]))).toBe("png");
  expect(wellFormedImage("evidence.png", png(3, [plte, pngChunk("sBIT", Uint8Array.from([8,8,8])), pngChunk("bKGD", Uint8Array.from([0])), hist, idat]))).toBe("png");
  expect(wellFormedImage("evidence.png", png(0, [pngChunk("sBIT", Uint8Array.from([8])), pngChunk("bKGD", Uint8Array.from([0,0])), idat]))).toBe("png");
  expect(wellFormedImage("evidence.png", png(6, [pngChunk("sBIT", Uint8Array.from([8,8,8,8,8])), idat]))).toBe(null);
  expect(wellFormedImage("evidence.png", png(6, [pngChunk("bKGD", new Uint8Array(3)), idat]))).toBe(null);
  expect(wellFormedImage("evidence.png", png(3, [plte, pngChunk("bKGD", new Uint8Array(6)), idat]))).toBe(null);
  expect(wellFormedImage("evidence.png", png(0, [pngChunk("sBIT", Uint8Array.from([8,8,8])), idat]))).toBe(null);
  expect(wellFormedImage("evidence.png", png(6, [hist, idat]))).toBe(null);
  expect(wellFormedImage("evidence.png", png(3, [plte, pngChunk("hIST", Uint8Array.from([0,1])), idat]))).toBe(null);
}); });
