// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (PNG Extensions specification, sTER chunk): the sTER chunk
// (stereo image indicator) contains exactly one byte, the stereo mode
// (0 = cross-fade, 1 = diverging). An sTER chunk with any other length
// (empty, or carrying extra bytes) is not a well-formed PNG. A PNG with
// no sTER is unchanged.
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
// sTER: exactly one stereo-mode byte (0 = cross-fade).
const ster = chunk("sTER", [0]);
const sterEmpty = chunk("sTER", []);
const sterTwo = chunk("sTER", [0, 0]);
const sterThree = chunk("sTER", [0, 0, 0]);
const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0, 0, 0, 4, 0, 1]);
const iend = chunk("IEND", []);
const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([...signature, ...chunks.flatMap((part) => [...part])]);

describe("scanner PNG sTER length (PNG Extensions spec: sTER is exactly one stereo-mode byte) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a PNG whose sTER is one byte", () => {
    expect(wellFormedImage("a.png", png(ihdr, ster, idat, iend))).toBe("png");
  });
  it("admits a PNG with no sTER unchanged", () => {
    expect(wellFormedImage("a.png", png(ihdr, idat, iend))).toBe("png");
  });
  it("rejects a PNG carrying an empty sTER", () => {
    expect(wellFormedImage("a.png", png(ihdr, sterEmpty, idat, iend))).toBeNull();
  });
  it("rejects a PNG carrying an over-long sTER", () => {
    expect(wellFormedImage("a.png", png(ihdr, sterTwo, idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr, sterThree, idat, iend))).toBeNull();
  });
});
