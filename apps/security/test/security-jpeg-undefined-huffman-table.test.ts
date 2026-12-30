// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ITU-T T.81, JPEG): a Define Huffman Table segment defines a
// Huffman table for a class (DC or AC) and identifier, and each scan component
// in a Start Of Scan segment names its DC and AC table selectors Td and Ta.
// A scan cannot be decoded when a component selects a table no DHT segment
// has defined, so such a file is not a well-formed JPEG. A DHT segment may
// appear before or after the SOF segment, as long as it precedes the scan.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const seg = (marker: number, data: ReadonlyArray<number>): number[] => [0xff, marker, ((data.length + 2) >> 8) & 0xff, (data.length + 2) & 0xff, ...data];
const dht = (...tables: ReadonlyArray<number>): number[] =>
  seg(0xc4, tables.flatMap((table) => [table, 1, ...Array.from({ length: 15 }, () => 0), 0]));
const sof = seg(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
const sos = (...selectors: ReadonlyArray<number>): number[] =>
  seg(0xda, [selectors.length, ...selectors.flatMap((selector, index) => [index + 1, selector]), 0, 63, 0]);
const jpeg = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([0xff, 0xd8, ...parts.flatMap((part) => [...part]), 0x2a, 0xff, 0xd9]);

describe("scanner JPEG scan components select defined Huffman tables (ITU-T T.81: SOS Td/Ta name DHT-defined tables) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a JPEG whose scan component selects defined tables", () => {
    expect(wellFormedImage("a.jpg", jpeg(dht(0x00, 0x10), sof, sos(0x00)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(sof, dht(0x00, 0x10), sos(0x00)))).toBe("jpeg");
    expect(wellFormedImage("a.jpg", jpeg(dht(0x00, 0x10, 0x01, 0x11), sof, sos(0x00, 0x11)))).toBe("jpeg");
  });
  it("rejects a JPEG whose scan component selects a table no DHT defines", () => {
    expect(wellFormedImage("a.jpg", jpeg(sof, sos(0x00)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dht(0x00), sof, sos(0x00)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dht(0x10), sof, sos(0x00)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dht(0x01, 0x11), sof, sos(0x00)))).toBeNull();
    expect(wellFormedImage("a.jpg", jpeg(dht(0x00, 0x10), sof, sos(0x00, 0x11)))).toBeNull();
  });
});
