// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const table = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (table[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const chunk = (type: string, data: ReadonlyArray<number>): number[] => {
  const body = [...new TextEncoder().encode(type), ...data];
  const crc = crc32(new Uint8Array(body));
  return [(data.length >>> 24) & 0xff, (data.length >>> 16) & 0xff, (data.length >>> 8) & 0xff, data.length & 0xff, ...body, (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff];
};

const png = (colorType: number, palette: ReadonlyArray<number> | null): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, colorType, 0, 0, 0]),
    ...(palette === null ? [] : chunk("PLTE", palette)),
    ...chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01]),
    ...chunk("IEND", []),
  ]);

describe('scanner PNG structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a palette PNG as media only when its palette precedes the image data", () => {
    expect(wellFormedImage("a.png", png(3, [0, 0, 0]))).toBe("png");
    expect(wellFormedImage("a.png", png(3, null))).toBeNull();
    expect(wellFormedImage("a.png", png(3, [0, 0]))).toBeNull();
    expect(wellFormedImage("a.png", png(0, [0, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.png", png(2, null))).toBe("png");
  });
});
