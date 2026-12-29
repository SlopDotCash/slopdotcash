// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// The PNG specification allows at most one hIST chunk, after PLTE and before IDAT.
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
const ihdr = chunk("IHDR", new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 8, 3, 0, 0, 0]));
const plte = chunk("PLTE", new Uint8Array([0, 0, 0]));
const hist = chunk("hIST", new Uint8Array([0, 1]));
const text = chunk("tEXt", new TextEncoder().encode("k\0v"));
const idat = chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1]));
const iend = chunk("IEND", new Uint8Array(0));
const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const png = (...middle: Uint8Array[]): Uint8Array =>
  new Uint8Array([signature, ihdr, plte, ...middle, idat, iend].flatMap((part) => [...part]));

describe('scanner PNG duplicate hIST (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("admits a PNG with no hIST or a single hIST", () => {
    expect(wellFormedImage("a.png", png())).toBe("png");
    expect(wellFormedImage("a.png", png(hist))).toBe("png");
    expect(wellFormedImage("a.png", png(text, hist))).toBe("png");
  });
  it("rejects a PNG carrying two hIST chunks", () => {
    expect(wellFormedImage("a.png", png(hist, hist))).toBeNull();
    expect(wellFormedImage("a.png", png(hist, text, hist))).toBeNull();
  });
});
