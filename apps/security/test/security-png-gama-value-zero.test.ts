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
const uint32Bytes = (value: number): Uint8Array => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
};
// A 1x1 RGBA PNG; the optional gAMA chunk carries gamma * 100000 as a
// four-byte unsigned integer (45455 for gamma 1/2.2), so a stored zero
// names a gamma of zero, which no image can have.
const png = (gama?: Uint8Array): Uint8Array => {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    ...(gama === undefined ? [] : [chunk("gAMA", gama)]),
    chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01])),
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

describe('scanner PNG gAMA chunk (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its gAMA chunk names a positive gamma", () => {
    expect(wellFormedImage("a.png", png())).toBe("png");
    expect(wellFormedImage("a.png", png(uint32Bytes(45455)))).toBe("png");
    expect(wellFormedImage("a.png", png(uint32Bytes(1)))).toBe("png");
    expect(wellFormedImage("a.png", png(uint32Bytes(100000)))).toBe("png");
    expect(wellFormedImage("a.png", png(uint32Bytes(0xffffffff)))).toBe("png");
    expect(wellFormedImage("a.png", png(uint32Bytes(0)))).toBeNull();
    expect(wellFormedImage("a.png", png(new Uint8Array([0, 0, 1])))).toBeNull();
    expect(wellFormedImage("a.png", png(new Uint8Array([0, 0, 0, 1, 0])))).toBeNull();
  });
});
