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
const ihdr = (): Uint8Array => {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  data[8] = 8;
  data[9] = 2;
  return chunk("IHDR", data);
};
const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const idat = chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1]));
const iend = chunk("IEND", new Uint8Array(0));
const png = (...parts: Uint8Array[]): Uint8Array => new Uint8Array(parts.flatMap((part) => [...part]));
// TIFF header (byte order, magic 42, first-IFD offset 8) + empty IFD (0 entries, no next IFD).
const exif = (order: string, magic: number, ifdOffset: number): Uint8Array => {
  const data = new Uint8Array(14);
  const view = new DataView(data.buffer);
  data.set(new TextEncoder().encode(order), 0);
  const little = order === "II";
  view.setUint16(2, magic, little);
  view.setUint32(4, ifdOffset, little);
  return chunk("eXIf", data);
};

describe('scanner PNG eXIf chunk (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its eXIf chunk carries a real TIFF header", () => {
    expect(wellFormedImage("a.png", png(signature, ihdr(), exif("II", 42, 8), idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(signature, ihdr(), exif("MM", 42, 8), idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(signature, ihdr(), exif("ZZ", 42, 8), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(), exif("II", 43, 8), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(), exif("MM", 42, 4), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(), exif("II", 42, 64), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(), chunk("eXIf", new Uint8Array([0x49, 0x49, 0x2a])), idat, iend))).toBeNull();
  });
});
