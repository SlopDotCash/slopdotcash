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
// cLLI data: the maximum content light level (maxCLL, the brightest pixel)
// and the maximum frame-average light level (maxFALL), each a uint32 in
// 0.0001 cd/m2. A frame average cannot exceed the brightest pixel in it,
// so when maxCLL is stated (non-zero) maxFALL must not exceed it.
const clli = (maxCll: number, maxFall: number): number[] => {
  const data = new Uint8Array(8);
  const view = new DataView(data.buffer);
  view.setUint32(0, maxCll);
  view.setUint32(4, maxFall);
  return [...data];
};
const png = (data: number[] | null): Uint8Array =>
  new Uint8Array([...signature, ...ihdr, ...(data === null ? [] : chunk("cLLI", data)), ...idat, ...iend]);

describe('scanner PNG cLLI chunk fields (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when a cLLI frame average does not exceed its stated content maximum", () => {
    expect(wellFormedImage("a.png", png(null))).toBe("png");
    // 1000 cd/m2 maxCLL, 400 cd/m2 maxFALL.
    expect(wellFormedImage("a.png", png(clli(10000000, 4000000)))).toBe("png");
    // A uniform frame: the average equals the brightest pixel.
    expect(wellFormedImage("a.png", png(clli(4000000, 4000000)))).toBe("png");
    expect(wellFormedImage("a.png", png(clli(0, 0)))).toBe("png");
    expect(wellFormedImage("a.png", png(clli(0, 4000000)))).toBe("png");
    expect(wellFormedImage("a.png", png(clli(10000000, 10000001)))).toBeNull();
    expect(wellFormedImage("a.png", png(clli(4000000, 10000000)))).toBeNull();
    expect(wellFormedImage("a.png", png(clli(1, 2)))).toBeNull();
    expect(wellFormedImage("a.png", png(clli(10000000, 4000000).slice(0, 7)))).toBeNull();
    expect(wellFormedImage("a.png", png([...clli(10000000, 4000000), 0]))).toBeNull();
  });
});
