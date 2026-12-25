// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Uint8Array): Uint8Array => {
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, data.length);
  const body = new Uint8Array([...new TextEncoder().encode(type), ...data]);
  const crc = new Uint8Array(4);
  new DataView(crc.buffer).setUint32(0, crc32(body));
  return new Uint8Array([...length, ...body, ...crc]);
};
const ihdr = (width: number, height: number, depth = 8, color = 2, interlace = 0): Uint8Array => {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  data[8] = depth;
  data[9] = color;
  data[12] = interlace;
  return chunk("IHDR", data);
};
const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const idat = chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1]));
const iend = chunk("IEND", new Uint8Array(0));
const png = (...parts: Uint8Array[]): Uint8Array => new Uint8Array(parts.flatMap((part) => [...part]));

describe('scanner PNG header structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its single IHDR names a real image", () => {
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 1), idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 1), ihdr(2, 2), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(0, 1), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 0), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 1, 3, 7), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 1, 8, 2, 2), idat, iend))).toBeNull();
  });

  it("lists an indexed PNG as media only with one palette before its data", () => {
    const palette = chunk("PLTE", new Uint8Array([0, 0, 0, 255, 255, 255]));
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 1, 1, 3), palette, idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 1, 1, 3), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 1, 1, 3), idat, palette, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 1, 1, 3), palette, palette, idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 1, 1, 3), chunk("PLTE", new Uint8Array([0, 0])), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 1, 1, 3), chunk("PLTE", new Uint8Array(9)), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(1, 1, 8, 0), palette, idat, iend))).toBeNull();
  });
});
