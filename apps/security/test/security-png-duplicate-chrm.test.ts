// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The PNG specification allows at most one cHRM chunk per datastream.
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
// cHRM: white point and red/green/blue chromaticities, eight uint32 values
// scaled by 100000 (sRGB primaries here).
const chrm = (whiteX: number): number[] =>
  chunk("cHRM", [whiteX, 32900, 64000, 33000, 30000, 60000, 15000, 6000].flatMap(uint32));
const png = (...middle: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [...uint32(1), ...uint32(1), 8, 2, 0, 0, 0]),
    ...middle.flat(),
    ...chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]),
    ...chunk("IEND", []),
  ]);

describe('scanner PNG duplicate cHRM (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a PNG with no cHRM or a single cHRM", () => {
    expect(wellFormedImage("a.png", png())).toBe("png");
    expect(wellFormedImage("a.png", png(chrm(31270)))).toBe("png");
    expect(wellFormedImage("a.png", png(chunk("tEXt", [107, 0, 118]), chrm(31270)))).toBe("png");
  });
  it("rejects a PNG carrying two cHRM chunks", () => {
    expect(wellFormedImage("a.png", png(chrm(31270), chrm(34570)))).toBeNull();
    expect(wellFormedImage("a.png", png(chrm(31270), chunk("tEXt", [107, 0, 118]), chrm(34570)))).toBeNull();
  });
});
