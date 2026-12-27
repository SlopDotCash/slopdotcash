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
const chrm = (values: ReadonlyArray<number>): Uint8Array => {
  const out = new Uint8Array(4 * values.length);
  values.forEach((value, index) => new DataView(out.buffer).setUint32(4 * index, value));
  return out;
};
// sRGB chromaticities scaled by 100000: white, red, green, blue.
const SRGB = [31270, 32900, 64000, 33000, 30000, 60000, 15000, 6000];
const png = (body: Uint8Array | null): Uint8Array => {
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 1);
  new DataView(ihdr.buffer).setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts = [chunk("IHDR", ihdr)];
  if (body !== null) parts.push(chunk("cHRM", body));
  parts.push(chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1])), chunk("IEND", new Uint8Array(0)));
  const joined = parts.flatMap((part) => [...part]);
  const out = new Uint8Array(8 + joined.length);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  out.set(joined, 8);
  return out;
};

describe("PNG cHRM", () => {
  it.each([
    ["sRGB chromaticities", png(chrm(SRGB)), "png"],
    ["coordinate at 1.0", png(chrm([100000, 0, 0, 100000, 0, 0, 0, 0])), "png"],
    ["no cHRM", png(null), "png"],
    ["empty cHRM", png(new Uint8Array(0)), null],
    ["seven values", png(chrm(SRGB.slice(0, 7))), null],
    ["nine values", png(chrm([...SRGB, 0])), null],
    ["white point x above 1.0", png(chrm([100001, ...SRGB.slice(1)])), null],
    ["blue y far above 1.0", png(chrm([...SRGB.slice(0, 7), 0xffffffff])), null],
  ] as const)("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.png", bytes)).toBe(want);
  });
});
