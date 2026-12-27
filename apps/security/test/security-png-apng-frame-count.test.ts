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
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const chunk = (type: string, data: number[]): number[] => {
  const body = [...new TextEncoder().encode(type), ...data];
  return [...u32(data.length), ...body, ...u32(crc32(body))];
};
const actl = (frames: number): number[] => chunk("acTL", [...u32(frames), ...u32(0)]);
const fctl = (sequence: number): number[] =>
  chunk("fcTL", [...u32(sequence), ...u32(2), ...u32(2), ...u32(0), ...u32(0), ...u16(1), ...u16(30), 0, 0]);
const fdat = (sequence: number): number[] => chunk("fdAT", [...u32(sequence), 0x78, 0x9c]);
const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]);
const png = (middle: number[][]): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [...u32(2), ...u32(2), 8, 6, 0, 0, 0]),
    ...middle.flat(),
    ...chunk("IEND", []),
  ]);

describe('scanner PNG APNG frame count (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an APNG as media only when the acTL num_frames equals the number of fcTL chunks", () => {
    expect(wellFormedImage("a.png", png([idat]))).toBe("png");
    expect(wellFormedImage("a.png", png([actl(1), fctl(0), idat]))).toBe("png");
    expect(wellFormedImage("a.png", png([actl(2), fctl(0), idat, fctl(1), fdat(2)]))).toBe("png");
    expect(wellFormedImage("a.png", png([actl(2), fctl(0), idat]))).toBeNull();
    expect(wellFormedImage("a.png", png([actl(1), fctl(0), idat, fctl(1), fdat(2)]))).toBeNull();
    expect(wellFormedImage("a.png", png([actl(2), idat]))).toBeNull();
    expect(wellFormedImage("a.png", png([actl(3), fctl(0), idat, fctl(1), fdat(2)]))).toBeNull();
    // A malformed acTL (not 8 bytes) is refused, not skipped as plain PNG.
    expect(wellFormedImage("a.png", png([chunk("acTL", u32(1)), fctl(0), idat]))).toBeNull();
    expect(wellFormedImage("a.png", png([chunk("acTL", [...u32(1), ...u32(0), 0]), fctl(0), idat]))).toBeNull();
    // A second acTL is refused even when the first one agrees.
    expect(wellFormedImage("a.png", png([actl(1), actl(2), fctl(0), idat]))).toBeNull();
    expect(wellFormedImage("a.png", png([actl(1), actl(1), fctl(0), idat]))).toBeNull();
  });
});
