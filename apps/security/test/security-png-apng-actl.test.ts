// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (bytes: ReadonlyArray<number>): number => {
  let c = 0xffffffff;
  for (const byte of bytes) c = (TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const chunk = (type: string, data: ReadonlyArray<number>): number[] => {
  const body = [...new TextEncoder().encode(type), ...data];
  return [...u32(data.length), ...body, ...u32(crc(body))];
};
const ihdr = chunk("IHDR", [...u32(1), ...u32(1), 8, 6, 0, 0, 0]);
const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01]);
const iend = chunk("IEND", []);
const plte = chunk("PLTE", [0, 0, 0]);
const actl = (frames: number, plays = 0): number[] => chunk("acTL", [...u32(frames), ...u32(plays)]);
const png = (...chunks: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunks.flat()]);

describe('scanner PNG APNG acTL (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its acTL animation control chunk is well-formed", () => {
    expect(wellFormedImage("a.png", png(ihdr, idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(ihdr, actl(2), idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(ihdr, actl(1, 3), idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(ihdr, actl(2), plte, idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(ihdr, plte, actl(2), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr, actl(0), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr, idat, actl(2), iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr, actl(2), actl(2), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr, chunk("acTL", u32(2)), idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr, chunk("acTL", [...u32(2), ...u32(0), ...u32(0)]), idat, iend))).toBeNull();
  });
});
