// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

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
const chunk = (type: string, body: ReadonlyArray<number>): number[] => {
  const typed = [...new TextEncoder().encode(type), ...body];
  const crc = crc32(typed);
  return [(body.length >>> 24) & 0xff, (body.length >>> 16) & 0xff, (body.length >>> 8) & 0xff, body.length & 0xff, ...typed, (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff];
};
const IHDR = chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
const tRNS = chunk("tRNS", [0, 0, 0, 0, 0, 0]);
const IDAT = chunk("IDAT", [0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01]);
const IEND = chunk("IEND", []);
const png = (...parts: ReadonlyArray<number>[]): Uint8Array =>
  Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...parts.flat()]);

describe('scanner png tRNS chunk order (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a png as media only when its tRNS chunk precedes IDAT", () => {
    expect(wellFormedImage("x.png", png(IHDR, IDAT, IEND))).toBe("png");
    expect(wellFormedImage("x.png", png(IHDR, tRNS, IDAT, IEND))).toBe("png");
    expect(wellFormedImage("x.png", png(IHDR, IDAT, tRNS, IEND))).toBeNull();
    expect(wellFormedImage("x.png", png(IHDR, IDAT, IDAT, tRNS, IEND))).toBeNull();
  });
});
