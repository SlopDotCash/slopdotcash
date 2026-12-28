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
// mDCv data: x/y chromaticities of the red, green and blue primaries and
// the white point as uint16 in 0.00002 increments (so x + y <= 50000 for
// each pair, since z = 1 - x - y cannot be negative), then the maximum
// and minimum mastering-display luminance as uint32 in 0.0001 cd/m2.
const mdcv = (coords: number[], maxLuminance: number, minLuminance: number): number[] => {
  const data = new Uint8Array(24);
  const view = new DataView(data.buffer);
  coords.forEach((value, index) => view.setUint16(index * 2, value));
  view.setUint32(16, maxLuminance);
  view.setUint32(20, minLuminance);
  return [...data];
};
// BT.2020 primaries, D65 white, 1000 cd/m2 max and 0.005 cd/m2 min.
const bt2020 = [35400, 14600, 8500, 39850, 6550, 2300, 15635, 16450];
const png = (data: number[] | null): Uint8Array =>
  new Uint8Array([...signature, ...ihdr, ...(data === null ? [] : chunk("mDCv", data)), ...idat, ...iend]);

describe('scanner PNG mDCv chunk fields (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when a mDCv chunk names real chromaticities and a luminance range", () => {
    expect(wellFormedImage("a.png", png(null))).toBe("png");
    expect(wellFormedImage("a.png", png(mdcv(bt2020, 10000000, 50)))).toBe("png");
    expect(wellFormedImage("a.png", png(mdcv([50000, 0, 0, 50000, 0, 0, 25000, 25000], 1, 0)))).toBe("png");
    expect(wellFormedImage("a.png", png(mdcv([50001, 0, 8500, 39850, 6550, 2300, 15635, 16450], 10000000, 50)))).toBeNull();
    expect(wellFormedImage("a.png", png(mdcv([35400, 14600, 8500, 39850, 30000, 30000, 15635, 16450], 10000000, 50)))).toBeNull();
    expect(wellFormedImage("a.png", png(mdcv([35400, 14600, 8500, 39850, 6550, 2300, 15635, 40000], 10000000, 50)))).toBeNull();
    expect(wellFormedImage("a.png", png(mdcv(bt2020, 50, 50)))).toBeNull();
    expect(wellFormedImage("a.png", png(mdcv(bt2020, 49, 50)))).toBeNull();
    expect(wellFormedImage("a.png", png(mdcv(bt2020, 0, 0)))).toBeNull();
    expect(wellFormedImage("a.png", png(mdcv(bt2020, 10000000, 50).slice(0, 23)))).toBeNull();
    expect(wellFormedImage("a.png", png([...mdcv(bt2020, 10000000, 50), 0]))).toBeNull();
  });
});
