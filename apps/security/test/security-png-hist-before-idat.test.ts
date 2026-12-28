// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The PNG chunk-ordering rules place hIST before IDAT: it gives the
// approximate usage frequency of each PLTE entry for the image data that
// follows, so an hIST arriving after IDAT is not well-formed.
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
const ihdr = chunk("IHDR", [...uint32(1), ...uint32(1), 8, 3, 0, 0, 0]);
const plte = chunk("PLTE", [255, 0, 0]);
const hist = chunk("hIST", [0, 1]);
const text = chunk("tEXt", [107, 0, 118]);
const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]);
const png = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...parts.flat(), ...chunk("IEND", [])]);

describe('scanner PNG hIST before IDAT (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a PNG with no hIST or an hIST before IDAT", () => {
    expect(wellFormedImage("a.png", png(plte, idat))).toBe("png");
    expect(wellFormedImage("a.png", png(plte, hist, idat))).toBe("png");
    expect(wellFormedImage("a.png", png(plte, text, hist, idat))).toBe("png");
  });
  it("rejects a PNG whose hIST follows IDAT", () => {
    expect(wellFormedImage("a.png", png(plte, idat, hist))).toBeNull();
    expect(wellFormedImage("a.png", png(plte, idat, text, hist))).toBeNull();
    expect(wellFormedImage("a.png", png(plte, idat, idat, hist))).toBeNull();
  });
});
