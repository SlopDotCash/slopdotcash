// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The PNG specification allows at most one gAMA chunk per datastream.
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: ReadonlyArray<number>): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const uint32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => {
  const body = [...[...tag].map((char) => char.charCodeAt(0)), ...data];
  return [...uint32(data.length), ...body, ...uint32(crc32(body))];
};
// gAMA: image gamma as an unsigned integer scaled by 100000 (45455 = 0.45455).
const gama = (value: number): number[] => chunk("gAMA", uint32(value));
const png = (...middle: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [...uint32(1), ...uint32(1), 8, 2, 0, 0, 0]),
    ...middle.flat(),
    ...chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]),
    ...chunk("IEND", []),
  ]);

describe('scanner PNG duplicate gAMA (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a PNG with no gAMA or a single gAMA", () => {
    expect(wellFormedImage("a.png", png())).toBe("png");
    expect(wellFormedImage("a.png", png(gama(45455)))).toBe("png");
    expect(wellFormedImage("a.png", png(chunk("tEXt", [107, 0, 118]), gama(45455)))).toBe("png");
  });
  it("rejects a PNG carrying two gAMA chunks", () => {
    expect(wellFormedImage("a.png", png(gama(45455), gama(100000)))).toBeNull();
    expect(wellFormedImage("a.png", png(gama(45455), chunk("tEXt", [107, 0, 118]), gama(45455)))).toBeNull();
    // gAMA data is exactly 4 bytes.
    expect(wellFormedImage("a.png", png(chunk("gAMA", [0, 0, 0xb1])))).toBeNull();
    expect(wellFormedImage("a.png", png(chunk("gAMA", [0, 0, 0xb1, 0x8f, 0])))).toBeNull();
  });
});
