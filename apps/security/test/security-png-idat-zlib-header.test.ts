// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: number[]): number[] => {
  const body = new Uint8Array([...new TextEncoder().encode(type), ...data]);
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, data.length);
  const crc = new Uint8Array(4);
  new DataView(crc.buffer).setUint32(0, crc32(body));
  return [...length, ...body, ...crc];
};
const ihdr = chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
const png = (...idats: number[][]): Uint8Array =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...idats.flatMap((data) => chunk("IDAT", data)), ...chunk("IEND", [])]);

describe('scanner PNG IDAT zlib header (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its IDAT stream opens with a valid zlib header", () => {
    expect(wellFormedImage("a.png", png([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1]))).toBe("png");
    expect(wellFormedImage("a.png", png([0x78], [0x9c, 0x63, 0, 0, 0, 1, 0, 1]))).toBe("png");
    expect(wellFormedImage("a.png", png([0x78, 0x9d, 0x63, 0, 0, 0, 1, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.png", png([0x79, 0x18, 0x63, 0, 0, 0, 1, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.png", png([0x88, 0x1c, 0x63, 0, 0, 0, 1, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.png", png([0x78, 0xbb, 0, 0, 0, 1, 0x63, 0, 0, 0, 1, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.png", png([0x78]))).toBeNull();
    expect(wellFormedImage("a.png", png([]))).toBeNull();
  });
});
