// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const table = (classAndId: number): number[] => [classAndId, 1, ...Array.from({ length: 15 }, () => 0), 0x00];

const jpeg = (...classAndIds: number[]): Uint8Array => {
  const dht = classAndIds.flatMap(table);
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0, 11, 8, 0, 1, 0, 1, 1, 1, 0x11, 0,
    0xff, 0xc4, 0, 2 + dht.length, ...dht,
    0xff, 0xda, 0, 8, 1, 1, 0x00, 0, 63, 0, 0x00,
    0xff, 0xd9,
  ]);
};

describe('scanner JPEG DHT table class and identifier (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when each Huffman table names a DC or AC class and an identifier from 0 to 3", () => {
    expect(wellFormedImage("a.jpg", jpeg(0x00))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0x13))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0x00, 0x11))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0x10, 0x03))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(0x20))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0xf0))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0x04))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0x1f))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0x00, 0x31))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0x10, 0x09))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(0x24))).toBeNull();
  });
});
