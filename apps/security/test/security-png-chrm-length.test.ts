// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PNG Specification, cHRM chunk): the cHRM chunk
// (primary chromaticities and white point) contains eight four-byte
// unsigned integers: white point x/y, red x/y, green x/y, and blue x/y,
// for exactly 32 bytes. A cHRM chunk with any other length (empty,
// truncated, or carrying extra bytes) is not a well-formed PNG. A PNG
// with no cHRM is unchanged.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: ReadonlyArray<number>): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const chunk = (type: string, data: ReadonlyArray<number>): number[] => {
  const body = [...ascii(type), ...data];
  return [...u32(data.length), ...body, ...u32(crc32(body))];
};
// IHDR: 1x1, bit depth 8, colour type 2 (truecolour), compression/filter 0, interlace 0.
const ihdr = chunk("IHDR", [...u32(1), ...u32(1), 8, 2, 0, 0, 0]);
// cHRM: eight chromaticity values (x100000), exactly 32 bytes.
const chrmData = [31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000].flatMap(u32);
const chrm = chunk("cHRM", chrmData);
const chrmEmpty = chunk("cHRM", []);
const chrmShort = chunk("cHRM", chrmData.slice(0, 31));
const chrmLong = chunk("cHRM", [...chrmData, 0]);
const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0, 0, 0, 4, 0, 1]);
const iend = chunk("IEND", []);
const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([...signature, ...chunks.flatMap((part) => [...part])]);

describe("scanner PNG cHRM length (PNG spec: cHRM is exactly eight four-byte chromaticities, 32 bytes) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a PNG whose cHRM is 32 bytes", () => {
    expect(wellFormedImage("a.png", png(ihdr, chrm, idat, iend))).toBe("png");
  });
  it("admits a PNG with no cHRM unchanged", () => {
    expect(wellFormedImage("a.png", png(ihdr, idat, iend))).toBe("png");
  });
  it("rejects a PNG carrying an empty or truncated cHRM", () => {
    expect(wellFormedImage("a.png", png(ihdr, chrmEmpty, idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr, chrmShort, idat, iend))).toBeNull();
  });
  it("rejects a PNG carrying an over-long cHRM", () => {
    expect(wellFormedImage("a.png", png(ihdr, chrmLong, idat, iend))).toBeNull();
  });
});
