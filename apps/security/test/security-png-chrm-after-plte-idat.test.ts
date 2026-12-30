// PNG spec: the cHRM chunk must precede the PLTE and IDAT chunks, so a
// cHRM appearing after either is not a well-formed PNG.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: number[]): number => {
  let crc = 0xffffffff;
  for (const b of bytes) crc = (crcTable[(crc ^ b) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const u32 = (v: number): number[] => [(v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff];
const ascii = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
const chunk = (type: string, data: number[]): number[] => {
  const body = [...ascii(type), ...data];
  return [...u32(data.length), ...body, ...u32(crc32(body))];
};
const ihdr = chunk("IHDR", [...u32(1), ...u32(1), 8, 3, 0, 0, 0]);
const plte = chunk("PLTE", [0, 0, 0]);
const target = chunk("cHRM", new Array<number>(32).fill(0));
const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1]);
const iend = chunk("IEND", []);
const png = (...parts: number[][]): Uint8Array =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...parts.flat()]);
describe("scanner PNG cHRM ordering (PNG spec: cHRM precedes PLTE and IDAT)", () => {
  it("admits cHRM before PLTE and IDAT", () => {
    expect(wellFormedImage("a.png", png(ihdr, target, plte, idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(ihdr, plte, idat, iend))).toBe("png");
  });
  it("rejects cHRM after PLTE", () => {
    expect(wellFormedImage("a.png", png(ihdr, plte, target, idat, iend))).toBeNull();
  });
  it("rejects cHRM after IDAT", () => {
    expect(wellFormedImage("a.png", png(ihdr, plte, idat, target, iend))).toBeNull();
  });
});
