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
// The PNG specification allows multiple sPLT (suggested palette) chunks,
// but each one must carry a different palette name.
const splt = (name: string, depth = 8): Uint8Array =>
  chunk("sPLT", [
    ...new TextEncoder().encode(name),
    0,
    depth,
    ...(depth === 8 ? [255, 0, 0, 255, 0, 1] : [0, 255, 0, 0, 0, 0, 255, 255, 0, 1]),
  ]);
const text = chunk("tEXt", [...new TextEncoder().encode("k\0v")]);
const png = (...parts: Uint8Array[]): Uint8Array => new Uint8Array([...signature, ...ihdr, ...parts.flatMap((part) => [...part]), ...iend]);

describe('scanner PNG duplicate sPLT palette name (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its sPLT palette names are distinct", () => {
    expect(wellFormedImage("a.png", png(idat))).toBe("png");
    expect(wellFormedImage("a.png", png(splt("pal"), idat))).toBe("png");
    expect(wellFormedImage("a.png", png(splt("pal"), splt("other"), idat))).toBe("png");
    expect(wellFormedImage("a.png", png(splt("pal"), splt("other", 16), text, text, idat))).toBe("png");
    expect(wellFormedImage("a.png", png(splt("pal"), splt("pal"), idat))).toBeNull();
    expect(wellFormedImage("a.png", png(splt("pal"), splt("other"), splt("pal"), idat))).toBeNull();
    expect(wellFormedImage("a.png", png(splt("pal", 16), splt("pal"), idat))).toBeNull();
  });
});
