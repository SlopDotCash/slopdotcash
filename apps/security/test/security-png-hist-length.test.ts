// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: number[]): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: number[]): number[] => {
  const body = [...type].map((char) => char.charCodeAt(0)).concat(data);
  const crc = crc32(body);
  return [(data.length >>> 24) & 0xff, (data.length >>> 16) & 0xff, (data.length >>> 8) & 0xff, data.length & 0xff, ...body, (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff];
};
const ihdr = chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 3, 0, 0, 0]);
const plte = chunk("PLTE", [0, 0, 0, 255, 255, 255]);
const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0, 0, 0, 2, 0, 1]);
const iend = chunk("IEND", []);
const png = (middle: number[][]): Uint8Array => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...middle.flat(), ...idat, ...iend]);

describe('scanner PNG hIST length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when hIST carries one 2-byte count per PLTE entry, after PLTE and before IDAT", () => {
    expect(wellFormedImage("a.png", png([plte]))).toBe("png");
    expect(wellFormedImage("a.png", png([plte, chunk("hIST", [0, 1, 0, 2])]))).toBe("png");
    expect(wellFormedImage("a.png", png([plte, chunk("hIST", [])]))).toBeNull();
    expect(wellFormedImage("a.png", png([plte, chunk("hIST", [0, 1])]))).toBeNull();
    expect(wellFormedImage("a.png", png([plte, chunk("hIST", [0, 1, 0, 2, 0, 3])]))).toBeNull();
    expect(wellFormedImage("a.png", png([chunk("hIST", [0, 1, 0, 2]), plte]))).toBeNull();
  });
});
