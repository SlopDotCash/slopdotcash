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
const png = (body: Uint8Array | null): Uint8Array => {
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, 1);
  new DataView(ihdr.buffer).setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const parts = [chunk("IHDR", ihdr)];
  if (body !== null) parts.push(chunk("gIFt", body));
  parts.push(chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1])), chunk("IEND", new Uint8Array(0)));
  const joined = parts.flatMap((part) => [...part]);
  const out = new Uint8Array(8 + joined.length);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  out.set(joined, 8);
  return out;
};
const gift = (fields: ReadonlyArray<number> = [0, 0, 80, 16], text = "hi", length?: number): Uint8Array => {
  const body = new Uint8Array(length ?? 24 + text.length);
  const view = new DataView(body.buffer);
  fields.forEach((field, index) => {
    if (body.length >= 4 * index + 4) view.setUint32(4 * index, field >>> 0);
  });
  if (body.length > 17) {
    body[16] = 8;
    body[17] = 16;
  }
  if (body.length >= 24) body.set(new TextEncoder().encode(text), 24);
  return body;
};

describe("PNG gIFt chunk", () => {
  it.each([
    ["grid 80x16 with text", png(gift()), "png"],
    ["header only, no text", png(gift([0, 0, 80, 16], "")), "png"],
    ["no gIFt", png(null), "png"],
    ["length 23 (truncated header)", png(gift([0, 0, 80, 16], "", 23)), null],
    ["length 0", png(new Uint8Array(0)), null],
    ["left position 0x80000000", png(gift([0x80000000, 0, 80, 16])), null],
    ["top position 0xffffffff", png(gift([0, 0xffffffff, 80, 16])), null],
    ["grid width 0x80000000", png(gift([0, 0, 0x80000000, 16])), null],
    ["grid height 0xffffffff", png(gift([0, 0, 80, 0xffffffff])), null],
  ])("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.png", bytes)).toBe(want);
  });
});
