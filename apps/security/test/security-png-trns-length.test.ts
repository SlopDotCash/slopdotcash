// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// PNG tRNS: greyscale carries one 2-byte transparent sample, truecolour
// three (6 bytes), palette 1-256 alpha values; the alpha colour types
// (4 and 6) must not carry tRNS at all, and tRNS precedes IDAT.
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
const png = (colorType: number, trnsLength: number | null, afterIdat = false): Uint8Array => {
  const ihdr = chunk("IHDR", [...uint32(1), ...uint32(1), 8, colorType, 0, 0, 0]);
  const plte = colorType === 3 ? chunk("PLTE", [0, 0, 0]) : [];
  const trns = trnsLength === null ? [] : chunk("tRNS", Array.from({ length: trnsLength }, () => 0));
  const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]);
  const iend = chunk("IEND", []);
  const parts = afterIdat ? [ihdr, plte, idat, trns, iend] : [ihdr, plte, trns, idat, iend];
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...parts.flat()]);
};

describe('scanner PNG tRNS length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its tRNS chunk matches its colour type", () => {
    expect(wellFormedImage("a.png", png(0, 2))).toBe("png");
    expect(wellFormedImage("a.png", png(0, 1))).toBeNull();
    expect(wellFormedImage("a.png", png(0, 3))).toBeNull();
    expect(wellFormedImage("a.png", png(0, 0))).toBeNull();
    expect(wellFormedImage("a.png", png(2, 6))).toBe("png");
    expect(wellFormedImage("a.png", png(2, 2))).toBeNull();
    expect(wellFormedImage("a.png", png(2, 7))).toBeNull();
    expect(wellFormedImage("a.png", png(3, 1))).toBe("png");
    expect(wellFormedImage("a.png", png(3, 0))).toBeNull();
    expect(wellFormedImage("a.png", png(3, 257))).toBeNull();
    expect(wellFormedImage("a.png", png(4, 2))).toBeNull();
    expect(wellFormedImage("a.png", png(6, 6))).toBeNull();
    expect(wellFormedImage("a.png", png(2, 6, true))).toBeNull();
    expect(wellFormedImage("a.png", png(2, null))).toBe("png");
  });
});
