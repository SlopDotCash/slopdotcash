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
const png = (width: number, height: number): Uint8Array => {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const idat = chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1]));
  return new Uint8Array([...signature, ...chunk("IHDR", ihdr), ...idat, ...chunk("IEND", new Uint8Array(0))]);
};

describe('scanner PNG IHDR dimension range (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when IHDR width and height are within 1..2^31-1", () => {
    expect(wellFormedImage("a.png", png(1, 1))).toBe("png");
    expect(wellFormedImage("a.png", png(0x7fffffff, 1))).toBe("png");
    expect(wellFormedImage("a.png", png(1, 0x7fffffff))).toBe("png");
    expect(wellFormedImage("a.png", png(0x80000000, 1))).toBeNull();
    expect(wellFormedImage("a.png", png(1, 0x80000000))).toBeNull();
    expect(wellFormedImage("a.png", png(0xffffffff, 0xffffffff))).toBeNull();
  });
});
