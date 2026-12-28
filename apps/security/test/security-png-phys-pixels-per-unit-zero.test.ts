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
// A 1x1 RGBA PNG; the optional pHYs chunk is nine bytes: pixels per
// unit X (4), pixels per unit Y (4), and a unit specifier (0 unknown,
// 1 metre). A zero on either axis names no density and no aspect ratio,
// so an encoder that does not know the resolution omits the chunk.
const phys = (x: number, y: number, unit: number): Uint8Array => {
  const data = new Uint8Array(9);
  data.set(uint32Bytes(x), 0);
  data.set(uint32Bytes(y), 4);
  data[8] = unit;
  return data;
};
const png = (physData?: Uint8Array): Uint8Array => {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    ...(physData === undefined ? [] : [chunk("pHYs", physData)]),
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

describe('scanner PNG pHYs chunk (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its pHYs chunk names positive pixels per unit", () => {
    expect(wellFormedImage("a.png", png())).toBe("png");
    expect(wellFormedImage("a.png", png(phys(2835, 2835, 1)))).toBe("png");
    expect(wellFormedImage("a.png", png(phys(1, 1, 0)))).toBe("png");
    expect(wellFormedImage("a.png", png(phys(0xffffffff, 1, 1)))).toBe("png");
    expect(wellFormedImage("a.png", png(phys(0, 2835, 1)))).toBeNull();
    expect(wellFormedImage("a.png", png(phys(2835, 0, 1)))).toBeNull();
    expect(wellFormedImage("a.png", png(phys(0, 0, 0)))).toBeNull();
    expect(wellFormedImage("a.png", png(phys(2835, 2835, 2)))).toBeNull();
    expect(wellFormedImage("a.png", png(phys(2835, 2835, 1).subarray(0, 8)))).toBeNull();
    expect(wellFormedImage("a.png", png(new Uint8Array([...phys(2835, 2835, 1), 0])))).toBeNull();
  });
});
