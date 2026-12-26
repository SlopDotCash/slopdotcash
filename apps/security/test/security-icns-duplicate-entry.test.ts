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
const be32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const chunk = (type: string, data: Uint8Array): number[] => {
  const body = [...new TextEncoder().encode(type), ...data];
  return [...be32(data.length), ...body, ...be32(crc32(new Uint8Array(body)))];
};
const ihdrData = new Uint8Array(13);
new DataView(ihdrData.buffer).setUint32(0, 1);
new DataView(ihdrData.buffer).setUint32(4, 1);
ihdrData[8] = 8;
ihdrData[9] = 2;
const png = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...chunk("IHDR", ihdrData),
  ...chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1])),
  ...chunk("IEND", new Uint8Array(0)),
]);
const entry = (type: string, body: Uint8Array): number[] => [...new TextEncoder().encode(type), ...be32(8 + body.length), ...body];
const icns = (...entries: number[][]): Uint8Array => {
  const body = entries.flat();
  return new Uint8Array([...new TextEncoder().encode("icns"), ...be32(8 + body.length), ...body]);
};

describe('scanner ICNS entry structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an ICNS as media only when each entry type appears once", () => {
    expect(wellFormedImage("a.icns", icns(entry("ic07", png)))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(entry("ic07", png), entry("ic08", png)))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(entry("ic07", png), entry("ic07", png)))).toBeNull();
    expect(wellFormedImage("a.icns", icns(entry("ic08", png), entry("ic07", png), entry("ic08", png)))).toBeNull();
  });
});
