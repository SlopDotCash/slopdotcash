// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// PNG tIME is a fixed seven bytes: a two-byte year, then month (1-12),
// day (1-31), hour (0-23), minute (0-59) and second (0-60, leap second).
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: ReadonlyArray<number>): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const uint32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => {
  const body = [...[...tag].map((char) => char.charCodeAt(0)), ...data];
  return [...uint32(data.length), ...body, ...uint32(crc32(body))];
};
const png = (time: ReadonlyArray<number> | null): Uint8Array => {
  const ihdr = chunk("IHDR", [...uint32(1), ...uint32(1), 8, 2, 0, 0, 0]);
  const timeChunk = time === null ? [] : chunk("tIME", time);
  const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]);
  const iend = chunk("IEND", []);
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...timeChunk, ...idat, ...iend]);
};
const at = (month: number, day: number, hour: number, minute: number, second: number): number[] => [0x07, 0xe8, month, day, hour, minute, second];

describe('scanner PNG tIME fields (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its tIME chunk is seven in-range bytes", () => {
    expect(wellFormedImage("a.png", png(at(1, 1, 0, 0, 0)))).toBe("png");
    expect(wellFormedImage("a.png", png(at(12, 31, 23, 59, 60)))).toBe("png");
    expect(wellFormedImage("a.png", png(null))).toBe("png");
    expect(wellFormedImage("a.png", png([0x07, 0xe8, 1, 1, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.png", png([...at(1, 1, 0, 0, 0), 0]))).toBeNull();
    expect(wellFormedImage("a.png", png(at(0, 1, 0, 0, 0)))).toBeNull();
    expect(wellFormedImage("a.png", png(at(13, 1, 0, 0, 0)))).toBeNull();
    expect(wellFormedImage("a.png", png(at(1, 0, 0, 0, 0)))).toBeNull();
    expect(wellFormedImage("a.png", png(at(1, 32, 0, 0, 0)))).toBeNull();
    expect(wellFormedImage("a.png", png(at(1, 1, 24, 0, 0)))).toBeNull();
    expect(wellFormedImage("a.png", png(at(1, 1, 0, 60, 0)))).toBeNull();
    expect(wellFormedImage("a.png", png(at(1, 1, 0, 0, 61)))).toBeNull();
  });
});
