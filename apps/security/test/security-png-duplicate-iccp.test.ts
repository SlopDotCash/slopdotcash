// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The PNG specification allows at most one iCCP chunk per datastream.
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
const text = (value: string): number[] => [...new TextEncoder().encode(value)];
// iCCP: profile name, null separator, compression method 0, compressed profile.
const iccp = (name: string): number[] => chunk("iCCP", [...text(name), 0, 0, 0x78, 0x9c, 0x63, 0x60, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01]);
const png = (...middle: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [...uint32(1), ...uint32(1), 8, 2, 0, 0, 0]),
    ...middle.flat(),
    ...chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]),
    ...chunk("IEND", []),
  ]);

describe('scanner PNG duplicate iCCP (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a PNG with no iCCP or a single iCCP", () => {
    expect(wellFormedImage("a.png", png())).toBe("png");
    expect(wellFormedImage("a.png", png(iccp("icc")))).toBe("png");
    expect(wellFormedImage("a.png", png(chunk("tEXt", [107, 0, 118]), iccp("icc")))).toBe("png");
  });
  it("rejects a PNG carrying two iCCP chunks", () => {
    expect(wellFormedImage("a.png", png(iccp("icc"), iccp("other")))).toBeNull();
    expect(wellFormedImage("a.png", png(iccp("icc"), chunk("tEXt", [107, 0, 118]), iccp("icc")))).toBeNull();
    // iCCP must precede PLTE and IDAT.
    expect(wellFormedImage("a.png", png(chunk("PLTE", [0, 0, 0]), iccp("icc")))).toBeNull();
    expect(wellFormedImage("a.png", png(chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]), iccp("icc")))).toBeNull();
  });
});
