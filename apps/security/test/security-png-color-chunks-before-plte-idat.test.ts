// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Uint8Array): Uint8Array => {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)));
  return bytes;
};
const ihdr = (color: number): Uint8Array => {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  data[8] = 8;
  data[9] = color;
  return chunk("IHDR", data);
};
// The PNG chunk-ordering rules require the colour-space chunks cHRM, gAMA,
// iCCP and sRGB to precede both PLTE and IDAT: they describe how the palette
// and pixel data that follow are to be interpreted.
const colour: ReadonlyArray<readonly [string, Uint8Array]> = [
  ["cHRM", new Uint8Array(32)],
  ["gAMA", new Uint8Array([0, 0, 0xb1, 0x8f])],
  ["iCCP", new Uint8Array([0x70, 0, 0, 0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1])],
  ["sRGB", new Uint8Array([0])],
];
const plte = chunk("PLTE", new Uint8Array([0, 0, 0]));
const idat = chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0x60, 0, 0, 0, 2, 0, 1]));
const png = (color: number, middle: ReadonlyArray<Uint8Array>): Uint8Array => {
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ihdr(color),
    ...middle,
    chunk("IEND", new Uint8Array()),
  ];
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
};

describe('scanner PNG colour chunk order (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when cHRM/gAMA/iCCP/sRGB precede PLTE and IDAT", () => {
    expect(wellFormedImage("a.png", png(6, [idat]))).toBe("png");
    expect(wellFormedImage("a.png", png(3, [plte, idat]))).toBe("png");
    for (const [type, data] of colour) {
      expect(wellFormedImage("a.png", png(6, [chunk(type, data), idat]))).toBe("png");
      expect(wellFormedImage("a.png", png(3, [chunk(type, data), plte, idat]))).toBe("png");
      expect(wellFormedImage("a.png", png(3, [plte, chunk(type, data), idat]))).toBeNull();
      expect(wellFormedImage("a.png", png(6, [idat, chunk(type, data)]))).toBeNull();
    }
  });
});
