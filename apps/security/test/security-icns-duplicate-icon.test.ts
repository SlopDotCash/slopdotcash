// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (Apple ICNS format): an .icns file holds one element per
// icon type, where the element type identifies the icon size and format
// (for example "ic07" is the 128x128 PNG icon). Two elements of the same
// icon type claim the same slot, so such a file is not a well-formed
// .icns. An .icns whose icon types are all distinct is unchanged.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const be32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const crc32 = (bytes: ReadonlyArray<number>): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
};
const pngChunk = (type: string, data: ReadonlyArray<number>): number[] => [
  ...be32(data.length),
  ...ascii(type),
  ...data,
  ...be32(crc32([...ascii(type), ...data])),
];
// 1x1 RGBA PNG: IHDR, IDAT, IEND.
const png = [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...pngChunk("IHDR", [...be32(1), ...be32(1), 8, 6, 0, 0, 0]),
  ...pngChunk("IDAT", [0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01]),
  ...pngChunk("IEND", []),
];
const element = (type: string, body: ReadonlyArray<number>): number[] => [...ascii(type), ...be32(body.length + 8), ...body];
const icns = (...elements: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = elements.flatMap((part) => [...part]);
  return new Uint8Array([...ascii("icns"), ...be32(body.length + 8), ...body]);
};

describe("scanner ICNS duplicate icon element (Apple ICNS format: one element per icon type) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an .icns with a single icon element", () => {
    expect(wellFormedImage("a.icns", icns(element("ic07", png)))).toBe("icns");
  });
  it("admits an .icns whose icon types are distinct", () => {
    expect(wellFormedImage("a.icns", icns(element("ic07", png), element("ic08", png)))).toBe("icns");
  });
  it("admits an .icns with a TOC element beside an icon", () => {
    expect(wellFormedImage("a.icns", icns(element("TOC ", []), element("ic07", png)))).toBe("icns");
  });
  it("rejects an .icns carrying the same icon type twice", () => {
    expect(wellFormedImage("a.icns", icns(element("ic07", png), element("ic07", png)))).toBeNull();
  });
  it("rejects a repeated icon type separated by another icon", () => {
    expect(wellFormedImage("a.icns", icns(element("ic07", png), element("ic08", png), element("ic07", png)))).toBeNull();
  });
});
