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
// A 1x1 RGB PNG carrying the given chunks before and after IDAT. In APNG an
// fdAT chunk carries the image data of one animation frame and must be
// preceded by that frame's fcTL frame-control chunk; frame data with no
// preceding fcTL belongs to no frame.
const png = (before: ReadonlyArray<Uint8Array>, after: ReadonlyArray<Uint8Array>): Uint8Array => {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const all = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    ...before,
    chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1])),
    ...after,
    chunk("IEND", new Uint8Array(0)),
  ];
  return new Uint8Array(all.flatMap((part) => [...part]));
};
const actl = chunk("acTL", new Uint8Array([0, 0, 0, 2, 0, 0, 0, 0]));
const fctl = (sequence: number): Uint8Array => {
  const data = new Uint8Array(26);
  const view = new DataView(data.buffer);
  view.setUint32(0, sequence);
  view.setUint32(4, 1);
  view.setUint32(8, 1);
  return chunk("fcTL", data);
};
const fdat = (sequence: number): Uint8Array => {
  const data = new Uint8Array(13);
  new DataView(data.buffer).setUint32(0, sequence);
  data.set([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1], 4);
  return chunk("fdAT", data);
};
const text = chunk("tEXt", new TextEncoder().encode("k\0v"));

describe('scanner APNG fdAT chunks (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when every fdAT follows an fcTL", () => {
    expect(wellFormedImage("a.png", png([], []))).toBe("png");
    expect(wellFormedImage("a.png", png([actl, fctl(0)], [fctl(1), fdat(2)]))).toBe("png");
    expect(wellFormedImage("a.png", png([actl], [fctl(0), fdat(1), fdat(2)]))).toBe("png");
    expect(wellFormedImage("a.png", png([], [fdat(0)]))).toBeNull();
    expect(wellFormedImage("a.png", png([fdat(0)], []))).toBeNull();
    expect(wellFormedImage("a.png", png([actl], [fdat(0)]))).toBeNull();
    expect(wellFormedImage("a.png", png([actl, text], [text, fdat(0)]))).toBeNull();
    expect(wellFormedImage("a.png", png([actl, fctl(0)], [fdat(1)]))).toBeNull();
    expect(wellFormedImage("a.png", png([actl, fctl(0)], [fctl(1), fdat(2), fdat(3)]))).toBe("png");
  });
});
