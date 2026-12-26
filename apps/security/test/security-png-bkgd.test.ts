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
const chunk = (tag: string, data: Uint8Array): Uint8Array => {
  const out = new Uint8Array(12 + data.length);
  new DataView(out.buffer).setUint32(0, data.length);
  out.set(new TextEncoder().encode(tag), 4);
  out.set(data, 8);
  new DataView(out.buffer).setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
};
const png = (color: number, bkgdLength: number | null): Uint8Array => {
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 1);
  new DataView(ihdr.buffer).setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = color;
  const parts = [chunk("IHDR", ihdr)];
  if (color === 3) parts.push(chunk("PLTE", new Uint8Array([0, 0, 0, 255, 255, 255])));
  if (bkgdLength !== null) parts.push(chunk("bKGD", new Uint8Array(bkgdLength)));
  parts.push(chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1])), chunk("IEND", new Uint8Array(0)));
  const joined = parts.flatMap((part) => [...part]);
  const out = new Uint8Array(8 + joined.length);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  out.set(joined, 8);
  return out;
};

describe("PNG bKGD chunk", () => {
  it.each([
    ["color 2 (RGB) length 6", png(2, 6), "png"],
    ["color 6 (RGBA) length 6", png(6, 6), "png"],
    ["color 0 (gray) length 2", png(0, 2), "png"],
    ["color 4 (gray+alpha) length 2", png(4, 2), "png"],
    ["color 3 (palette) length 1", png(3, 1), "png"],
    ["no bKGD", png(2, null), "png"],
    ["color 2 length 0", png(2, 0), null],
    ["color 2 length 2 (gray form)", png(2, 2), null],
    ["color 2 length 5 (truncated)", png(2, 5), null],
    ["color 2 length 7 (trailing byte)", png(2, 7), null],
    ["color 0 length 6 (RGB form)", png(0, 6), null],
    ["color 3 length 6 (RGB form)", png(3, 6), null],
    ["color 6 length 1 (palette form)", png(6, 1), null],
  ])("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.png", bytes)).toBe(want);
  });
});
