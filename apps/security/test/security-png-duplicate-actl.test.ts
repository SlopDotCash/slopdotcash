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
// A 1x1 RGB PNG carrying the given chunks before IDAT. The APNG
// specification allows at most one acTL animation control chunk in a
// datastream.
const actlData = new Uint8Array(8);
new DataView(actlData.buffer).setUint32(0, 2);
const actl = chunk("acTL", actlData);
const text = chunk("tEXt", new TextEncoder().encode("k\0v"));
const png = (before: ReadonlyArray<Uint8Array>): Uint8Array => {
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
    chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0, 0, 0, 4, 0, 1])),
    chunk("IEND", new Uint8Array(0)),
  ];
  return new Uint8Array(all.flatMap((part) => [...part]));
};

describe('scanner PNG duplicate acTL (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when it carries at most one acTL chunk", () => {
    expect(wellFormedImage("a.png", png([]))).toBe("png");
    expect(wellFormedImage("a.png", png([actl]))).toBe("png");
    expect(wellFormedImage("a.png", png([text, actl]))).toBe("png");
    expect(wellFormedImage("a.png", png([actl, actl]))).toBeNull();
    expect(wellFormedImage("a.png", png([actl, text, actl]))).toBeNull();
  });
});
