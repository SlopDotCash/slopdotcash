// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const encoder = new TextEncoder();

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: ReadonlyArray<number>): number[] {
  const body = [...encoder.encode(type), ...data];
  const crc = crc32(Uint8Array.from(body));
  const length = data.length;
  return [length >>> 24, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff, ...body, crc >>> 24, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff];
}

const ihdr = chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]);
const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1]);
const iend = chunk("IEND", []);

function png(...middle: ReadonlyArray<ReadonlyArray<number>>): Uint8Array {
  return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...middle.flat(), ...iend]);
}

describe('PNG chunk type reserved bit (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("requires the third letter of every chunk type to be uppercase", () => {
    expect(wellFormedImage("photo.png", png(idat))).toBe("png");
    expect(wellFormedImage("photo.png", png(chunk("abCD", [1]), idat))).toBe("png");
    expect(wellFormedImage("photo.png", png(chunk("tEXt", [107, 0, 118]), idat))).toBe("png");
    expect(wellFormedImage("photo.png", png(chunk("abcD", [1]), idat))).toBeNull();
    expect(wellFormedImage("photo.png", png(chunk("aBcD", [1]), idat))).toBeNull();
  });
});
