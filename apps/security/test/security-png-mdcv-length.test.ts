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
const chunk = (type: string, data: number[]): Uint8Array => {
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, data.length);
  const body = new Uint8Array([...new TextEncoder().encode(type), ...data]);
  const crc = new Uint8Array(4);
  new DataView(crc.buffer).setUint32(0, crc32(body));
  return new Uint8Array([...length, ...body, ...crc]);
};
const ihdrData = new Uint8Array(13);
new DataView(ihdrData.buffer).setUint32(0, 1);
new DataView(ihdrData.buffer).setUint32(4, 1);
ihdrData[8] = 8;
ihdrData[9] = 2;
const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ihdr = chunk("IHDR", [...ihdrData]);
const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1]);
const iend = chunk("IEND", []);
const png = (mdcv: number[] | null): Uint8Array =>
  new Uint8Array([...signature, ...ihdr, ...(mdcv === null ? [] : chunk("mDCv", mdcv)), ...idat, ...iend]);
const mdcv24 = [0x7c, 0x26, 0x84, 0xd0, 0x3d, 0x3c, 0xfc, 0x04, 0x39, 0x98, 0x09, 0x66, 0x3d, 0x13, 0x40, 0x42, 0x03, 0xe8, 0x00, 0x00, 0x00, 0x00, 0x13, 0x88];

describe('scanner PNG mDCv chunk length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when a mDCv chunk carries exactly its 24 defined bytes", () => {
    expect(wellFormedImage("a.png", png(null))).toBe("png");
    expect(wellFormedImage("a.png", png(mdcv24))).toBe("png");
    expect(wellFormedImage("a.png", png([]))).toBeNull();
    expect(wellFormedImage("a.png", png(mdcv24.slice(0, 23)))).toBeNull();
    expect(wellFormedImage("a.png", png([...mdcv24, 0]))).toBeNull();
  });
});
