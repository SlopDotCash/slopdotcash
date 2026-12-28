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
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
// APNG: every fcTL frame-control chunk introduces one animation frame whose
// image data follows it -- the IDAT chunks for a first frame declared before
// IDAT, otherwise fdAT chunks. An fcTL followed by another fcTL or by IEND
// with no frame data in between declares a frame that has no image.
const actl = chunk("acTL", new Uint8Array([...u32(2), ...u32(0)]));
const fctl = (sequence: number): Uint8Array => {
  const data = new Uint8Array(26);
  const view = new DataView(data.buffer);
  view.setUint32(0, sequence);
  view.setUint32(4, 1);
  view.setUint32(8, 1);
  view.setUint16(20, 1);
  view.setUint16(22, 30);
  return chunk("fcTL", data);
};
const fdat = (sequence: number): Uint8Array =>
  chunk("fdAT", new Uint8Array([...u32(sequence), 0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01]));
const text = chunk("tEXt", new TextEncoder().encode("k\0v"));
const png = (before: ReadonlyArray<Uint8Array>, after: ReadonlyArray<Uint8Array> = []): Uint8Array => {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    ...before,
    chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01])),
    ...after,
    chunk("IEND", new Uint8Array(0)),
  ];
  return new Uint8Array(parts.flatMap((part) => [...part]));
};

describe("PNG APNG fcTL frame data", () => {
  it("admits a static PNG and APNG frames that carry their data", () => {
    expect(wellFormedImage("a.png", png([]))).toBe("png");
    // First frame before IDAT (IDAT is its data), second frame via fdAT.
    expect(wellFormedImage("a.png", png([actl, fctl(0)], [fctl(1), fdat(2)]))).toBe("png");
    // Default image outside the animation; frames after IDAT via fdAT,
    // one split across two fdAT chunks.
    expect(wellFormedImage("a.png", png([actl], [fctl(0), fdat(1), fctl(2), fdat(3), fdat(4)]))).toBe("png");
  });

  it("rejects an fcTL whose frame never carries image data", () => {
    // Trailing fcTL after IDAT, then IEND: no fdAT for that frame.
    expect(wellFormedImage("a.png", png([actl], [fctl(0)]))).toBeNull();
    // Two fcTL chunks in a row: the first frame has no data.
    expect(wellFormedImage("a.png", png([actl], [fctl(0), fctl(1), fdat(2)]))).toBeNull();
    // An intervening ancillary chunk does not supply the missing frame data.
    expect(wellFormedImage("a.png", png([actl], [fctl(0), text]))).toBeNull();
    // First frame declared, second fcTL before IDAT: the first frame's data
    // never arrives before the next frame starts.
    expect(wellFormedImage("a.png", png([actl, fctl(0), fctl(1)]))).toBeNull();
    // A sequence-number-only fdAT carries no image data for its frame.
    expect(wellFormedImage("a.png", png([actl], [fctl(0), chunk("fdAT", new Uint8Array(u32(1)))]))).toBeNull();
    expect(wellFormedImage("a.png", png([actl], [fctl(0), chunk("fdAT", new Uint8Array(0))]))).toBeNull();
    // A frame declared after IDAT fed by another IDAT instead of fdAT.
    expect(wellFormedImage("a.png", png([actl], [fctl(0), chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1])), fdat(1)]))).toBeNull();
  });
});
