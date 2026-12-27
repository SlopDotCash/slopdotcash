// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: number[] = []): number[] => {
  const body = [...new TextEncoder().encode(type), ...data];
  const crc = crc32(new Uint8Array(body));
  return [(data.length >>> 24) & 0xff, (data.length >>> 16) & 0xff, (data.length >>> 8) & 0xff, data.length & 0xff, ...body, (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff];
};
const png = (extraType: string | null): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
    ...(extraType === null ? [] : chunk(extraType, [1, 2, 3])),
    ...chunk("IDAT", [0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1]),
    ...chunk("IEND"),
  ]);

describe('scanner PNG chunk type reserved bit (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when every chunk type keeps its reserved third letter uppercase", () => {
    expect(wellFormedImage("a.png", png(null))).toBe("png");
    expect(wellFormedImage("a.png", png("abCd"))).toBe("png");
    expect(wellFormedImage("a.png", png("prVt"))).toBe("png");
    expect(wellFormedImage("a.png", png("abCD"))).toBe("png");
    expect(wellFormedImage("a.png", png("abcD"))).toBeNull();
    expect(wellFormedImage("a.png", png("tesT"))).toBeNull();
    expect(wellFormedImage("a.png", png("ABcD"))).toBeNull();
    expect(wellFormedImage("a.png", png("zzzt"))).toBeNull();
  });
});
