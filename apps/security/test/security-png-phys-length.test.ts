// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// PNG whose pHYs chunk carries a payload of the given length. The PNG
// specification fixes that payload at exactly nine bytes (pixels per unit
// X, pixels per unit Y, and the unit specifier), so any other length is
// not a decodable pHYs chunk.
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
const chunk = (type: string, data: ReadonlyArray<number>): number[] => {
  const body = new Uint8Array([...[...type].map((char) => char.charCodeAt(0)), ...data]);
  const crc = crc32(body);
  const length = data.length;
  return [
    (length >>> 24) & 0xff, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff,
    ...body,
    (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff,
  ];
};
const png = (phys: ReadonlyArray<number> | null): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]),
    ...(phys === null ? [] : chunk("pHYs", phys)),
    ...chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0, 0, 0, 4, 0, 1]),
    ...chunk("IEND", []),
  ]);

describe('scanner PNG pHYs length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its pHYs chunk holds the fixed nine-byte dimensions", () => {
    const nine = [0, 0, 0x0e, 0xc2, 0, 0, 0x0e, 0xc2, 1];
    expect(wellFormedImage("a.png", png(null))).toBe("png");
    expect(wellFormedImage("a.png", png(nine))).toBe("png");
    expect(wellFormedImage("a.png", png([...nine.slice(0, 8), 0]))).toBe("png");
    expect(wellFormedImage("a.png", png([]))).toBeNull();
    expect(wellFormedImage("a.png", png(nine.slice(0, 4)))).toBeNull();
    expect(wellFormedImage("a.png", png(nine.slice(0, 8)))).toBeNull();
    expect(wellFormedImage("a.png", png([...nine, 0]))).toBeNull();
  });
});
