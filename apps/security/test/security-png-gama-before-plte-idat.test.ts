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
const ihdr = (color: number): Uint8Array => {
  const data = new Uint8Array(13);
  const view = new DataView(data.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  data[8] = 8;
  data[9] = color;
  return chunk("IHDR", data);
};
const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const gama = chunk("gAMA", new Uint8Array([0, 0, 0xb1, 0x8f]));
const plte = chunk("PLTE", new Uint8Array([0, 0, 0]));
const idat = chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1]));
const iend = chunk("IEND", new Uint8Array(0));
const png = (...parts: Uint8Array[]): Uint8Array => new Uint8Array(parts.flatMap((part) => [...part]));

describe('scanner PNG gAMA placement (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when gAMA precedes PLTE and IDAT", () => {
    expect(wellFormedImage("a.png", png(signature, ihdr(2), idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(signature, ihdr(2), gama, idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(signature, ihdr(3), gama, plte, idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(signature, ihdr(3), plte, gama, idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(2), idat, gama, iend))).toBeNull();
    // gAMA data is exactly 4 bytes.
    expect(wellFormedImage("a.png", png(signature, ihdr(2), chunk("gAMA", new Uint8Array([0, 0, 0xb1])), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(signature, ihdr(2), chunk("gAMA", new Uint8Array([0, 0, 0xb1, 0x8f, 0])), idat, iend))).toBeNull();
  });
});
