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
// PNG gIFt (GIF plain text): grid left/top/width/height are 4-byte fields,
// then character cell width and height (1 byte each), foreground and
// background colours (3 bytes each), then the text. The grid and cell
// dimensions are pixel sizes, so none of them can be zero.
const gift = (gridWidth: number, gridHeight: number, cellWidth: number, cellHeight: number): Uint8Array =>
  chunk(
    "gIFt",
    new Uint8Array([
      ...u32(0), ...u32(0), ...u32(gridWidth), ...u32(gridHeight),
      cellWidth, cellHeight, 0, 0, 0, 255, 255, 255, 0x41,
    ]),
  );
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

describe("PNG gIFt text grid dimensions", () => {
  it("admits a static PNG and a gIFt grid with real dimensions", () => {
    expect(wellFormedImage("a.png", png([]))).toBe("png");
    expect(wellFormedImage("a.png", png([gift(8, 8, 8, 8)]))).toBe("png");
    expect(wellFormedImage("a.png", png([gift(1, 1, 1, 1)]))).toBe("png");
  });

  it("rejects a gIFt grid or character cell with a zero dimension", () => {
    expect(wellFormedImage("a.png", png([gift(0, 8, 8, 8)]))).toBeNull();
    expect(wellFormedImage("a.png", png([gift(8, 0, 8, 8)]))).toBeNull();
    expect(wellFormedImage("a.png", png([gift(8, 8, 0, 8)]))).toBeNull();
    expect(wellFormedImage("a.png", png([gift(8, 8, 8, 0)]))).toBeNull();
    // A gIFt too short to hold the 24-byte grid header is not a grid either.
    expect(wellFormedImage("a.png", png([chunk("gIFt", new Uint8Array(10))]))).toBeNull();
  });
});
