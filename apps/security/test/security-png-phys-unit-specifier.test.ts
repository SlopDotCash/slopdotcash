// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A PNG pHYs chunk is exactly nine bytes: pixels per unit X (4), pixels
// per unit Y (4), and a unit specifier byte that is 0 (unknown) or 1 (metre).
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: ReadonlyArray<number>): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: ReadonlyArray<number>): number[] => {
  const body = [...type].map((char) => char.charCodeAt(0)).concat(data);
  const crc = crc32(body);
  return [
    (data.length >>> 24) & 0xff, (data.length >>> 16) & 0xff, (data.length >>> 8) & 0xff, data.length & 0xff,
    ...body,
    (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff,
  ];
};
const phys = (unit: number, length = 9): number[] =>
  [0, 0, 0x0e, 0xc2, 0, 0, 0x0e, 0xc2, unit].slice(0, length).concat(Array.from({ length: Math.max(0, length - 9) }, () => 0));
const png = (data: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
    ...chunk("pHYs", data),
    ...chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0, 0, 0, 2, 0, 1]),
    ...chunk("IEND", []),
  ]);

describe('scanner PNG pHYs unit specifier (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its pHYs chunk is nine bytes with unit specifier 0 or 1", () => {
    expect(wellFormedImage("a.png", png(phys(0)))).toBe("png");
    expect(wellFormedImage("a.png", png(phys(1)))).toBe("png");
    expect(wellFormedImage("a.png", png(phys(2)))).toBeNull();
    expect(wellFormedImage("a.png", png(phys(255)))).toBeNull();
    expect(wellFormedImage("a.png", png([]))).toBeNull();
    expect(wellFormedImage("a.png", png(phys(1, 8)))).toBeNull();
    expect(wellFormedImage("a.png", png(phys(1, 10)))).toBeNull();
  });
});
