// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// PNG zTXt carries a 1-79 byte keyword of printable Latin-1 (32-126 and
// 161-255) with no leading, trailing or consecutive spaces, a null
// separator, a compression-method byte (only 0, deflate, is defined), then
// the compressed text.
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
const zlib = [0x78, 0x9c, 0xcb, 0x48, 0xcd, 0xc9, 0xc9, 0x07, 0x00, 0x06, 0x2c, 0x02, 0x15];
const png = (ztxt: ReadonlyArray<number> | null): Uint8Array => {
  const ihdr = chunk("IHDR", [...uint32(1), ...uint32(1), 8, 2, 0, 0, 0]);
  const textChunk = ztxt === null ? [] : chunk("zTXt", ztxt);
  const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]);
  const iend = chunk("IEND", []);
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...textChunk, ...idat, ...iend]);
};
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));

describe('scanner PNG zTXt compression method (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its zTXt keyword and compression method are well-formed", () => {
    expect(wellFormedImage("a.png", png([...ascii("Title"), 0, 0, ...zlib]))).toBe("png");
    expect(wellFormedImage("a.png", png([0xa9, 0, 0, ...zlib]))).toBe("png");
    expect(wellFormedImage("a.png", png([...Array(79).fill(0x61), 0, 0, ...zlib]))).toBe("png");
    expect(wellFormedImage("a.png", png([...ascii("My Title"), 0, 0, ...zlib]))).toBe("png");
    expect(wellFormedImage("a.png", png(null))).toBe("png");
    expect(wellFormedImage("a.png", png([...ascii("Title"), 0, 1, ...zlib]))).toBeNull();
    expect(wellFormedImage("a.png", png([...ascii("Title"), 0, 255, ...zlib]))).toBeNull();
    expect(wellFormedImage("a.png", png([...ascii("Title"), 0]))).toBeNull();
    expect(wellFormedImage("a.png", png([...ascii("Title"), 0, 0]))).toBeNull();
    expect(wellFormedImage("a.png", png([0, 0, ...zlib]))).toBeNull();
    expect(wellFormedImage("a.png", png([...Array(80).fill(0x61), 0, 0, ...zlib]))).toBeNull();
    expect(wellFormedImage("a.png", png(ascii("Titlehello")))).toBeNull();
    expect(wellFormedImage("a.png", png([...ascii(" Title"), 0, 0, ...zlib]))).toBeNull();
    expect(wellFormedImage("a.png", png([...ascii("Title "), 0, 0, ...zlib]))).toBeNull();
    expect(wellFormedImage("a.png", png([...ascii("My  Title"), 0, 0, ...zlib]))).toBeNull();
    expect(wellFormedImage("a.png", png([0x54, 0x01, 0, 0, ...zlib]))).toBeNull();
    expect(wellFormedImage("a.png", png([0x54, 0x7f, 0, 0, ...zlib]))).toBeNull();
    expect(wellFormedImage("a.png", png([0x54, 0x85, 0, 0, ...zlib]))).toBeNull();
  });
});
