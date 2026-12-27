// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: number[]): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const u16 = (value: number): number[] => [(value >> 8) & 0xff, value & 0xff];
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const chunk = (type: string, data: number[]): number[] => {
  const body = [...new TextEncoder().encode(type), ...data];
  return [...u32(data.length), ...body, ...u32(crc32(body))];
};

interface Frame {
  readonly w?: number;
  readonly h?: number;
  readonly x?: number;
  readonly y?: number;
  readonly dispose?: number;
  readonly blend?: number;
  readonly fctlLength?: number;
}

const png = ({ w = 2, h = 2, x = 0, y = 0, dispose = 0, blend = 0, fctlLength = 26 }: Frame = {}): Uint8Array => {
  const fctl = [...u32(0), ...u32(w), ...u32(h), ...u32(x), ...u32(y), ...u16(1), ...u16(30), dispose, blend].slice(0, fctlLength);
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [...u32(2), ...u32(2), 8, 6, 0, 0, 0]),
    ...chunk("acTL", [...u32(1), ...u32(0)]),
    ...chunk("fcTL", fctl),
    ...chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]),
    ...chunk("IEND", []),
  ]);
};

describe('scanner PNG APNG fcTL (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an APNG as media only when each fcTL frame rectangle fits the IHDR canvas with valid dispose/blend ops", () => {
    expect(wellFormedImage("a.png", png())).toBe("png");
    expect(wellFormedImage("a.png", png({ w: 1, h: 1, x: 1, y: 1, dispose: 2, blend: 1 }))).toBe("png");
    expect(wellFormedImage("a.png", png({ w: 0 }))).toBeNull();
    expect(wellFormedImage("a.png", png({ h: 0 }))).toBeNull();
    expect(wellFormedImage("a.png", png({ w: 2, x: 1 }))).toBeNull();
    expect(wellFormedImage("a.png", png({ h: 2, y: 1 }))).toBeNull();
    expect(wellFormedImage("a.png", png({ dispose: 3 }))).toBeNull();
    expect(wellFormedImage("a.png", png({ blend: 2 }))).toBeNull();
    expect(wellFormedImage("a.png", png({ fctlLength: 25 }))).toBeNull();
  });
});
