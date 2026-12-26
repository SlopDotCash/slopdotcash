// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A JPEG DHT segment (marker 0xC4) holds one or more Huffman tables. Each
// table starts with a class/id byte (class 0 DC or 1 AC, id 0-3), then 16
// code-length counts, then exactly as many symbol bytes as the counts sum
// to (1-256), so the tables must exactly fill the segment.
const segment = (marker: number, data: ReadonlyArray<number>): number[] => [
  0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data,
];
const table = (classAndId: number, counts: ReadonlyArray<number>, symbols: number): number[] => [
  classAndId, ...counts, ...Array.from({ length: symbols }, () => 0),
];
const oneSymbol = table(0x00, [1, ...Array.from({ length: 15 }, () => 0)], 1);
const jpeg = (dht: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([
    0xff, 0xd8,
    ...segment(0xc4, dht),
    ...segment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0, 0, 63, 0]),
    0x00, 0xff, 0xd9,
  ]);

describe('scanner JPEG DHT length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a JPEG as media only when its DHT tables exactly fill the segment", () => {
    expect(wellFormedImage("a.jpg", jpeg(oneSymbol))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([...oneSymbol, ...table(0x11, [2, ...Array.from({ length: 15 }, () => 0)], 2)]))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(table(0x10, Array.from({ length: 16 }, () => 16), 256)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg([]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([0x00, 1, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0x00, [2, ...Array.from({ length: 15 }, () => 0)], 1)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg([...oneSymbol, 0x00]))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0x20, [1, ...Array.from({ length: 15 }, () => 0)], 1)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0x04, [1, ...Array.from({ length: 15 }, () => 0)], 1)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0x00, Array.from({ length: 16 }, () => 0), 0)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(table(0x00, [255, 2, ...Array.from({ length: 14 }, () => 0)], 257)))).toBeNull();
  });
});
