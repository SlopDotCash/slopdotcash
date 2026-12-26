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
const png = (depth: number, color: number, sbit: number[] | null): Uint8Array => {
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 1);
  new DataView(ihdr.buffer).setUint32(4, 1);
  ihdr[8] = depth;
  ihdr[9] = color;
  const parts = [chunk("IHDR", ihdr)];
  if (sbit !== null) parts.push(chunk("sBIT", new Uint8Array(sbit)));
  parts.push(chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1])), chunk("IEND", new Uint8Array(0)));
  const body = parts.flatMap((part) => [...part]);
  const out = new Uint8Array(8 + body.length);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  out.set(body, 8);
  return out;
};

describe("PNG sBIT", () => {
  it.each([
    ["gray8 sBIT[8]", png(8, 0, [8]), "png"],
    ["rgb8 sBIT[8,8,8]", png(8, 2, [8, 8, 8]), "png"],
    ["rgba16 sBIT[16,16,16,16]", png(16, 6, [16, 16, 16, 16]), "png"],
    ["grayalpha8 sBIT[8,8]", png(8, 4, [8, 8]), "png"],
    ["no sBIT", png(8, 2, null), "png"],
    ["gray8 sBIT 2 bytes", png(8, 0, [8, 8]), null],
    ["rgb8 sBIT 1 byte", png(8, 2, [8]), null],
    ["rgba8 sBIT 3 bytes", png(8, 6, [8, 8, 8]), null],
    ["gray8 sBIT[0]", png(8, 0, [0]), null],
    ["gray8 sBIT[9] over depth", png(8, 0, [9]), null],
    ["palette8 sBIT[8,8] short", png(8, 3, [8, 8]), null],
  ] as const)("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.png", bytes)).toBe(want);
  });
});
