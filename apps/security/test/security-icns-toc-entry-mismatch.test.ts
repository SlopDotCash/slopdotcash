// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (Apple Icon Image format): the optional "TOC " element is a
// table of contents whose records each give the type and total size (header
// included) of an element in the file. A TOC record naming an element that
// is not present, or giving a size the named element does not have, does not
// describe the file it sits in, so the file is not a well-formed icns. An
// icns with no TOC, or whose TOC records match its elements, is unchanged.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: ReadonlyArray<number>): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const chunk = (type: string, data: ReadonlyArray<number>): number[] => {
  const body = [...ascii(type), ...data];
  return [...u32(data.length), ...body, ...u32(crc32(body))];
};
// Minimal PNG body for an icon element: IHDR 1x1 depth 8 colour type 2, IDAT, IEND.
const pngBody = [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...chunk("IHDR", [...u32(1), ...u32(1), 8, 2, 0, 0, 0]),
  ...chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0, 0, 0, 4, 0, 1]),
  ...chunk("IEND", []),
];
const element = (type: string, body: ReadonlyArray<number>): number[] => [...ascii(type), ...u32(body.length + 8), ...body];
const ic07 = element("ic07", pngBody);
const ic08 = element("ic08", pngBody);
const record = (type: string, size: number): number[] => [...ascii(type), ...u32(size)];
const toc = (...records: ReadonlyArray<ReadonlyArray<number>>): number[] => element("TOC ", records.flatMap((part) => [...part]));
const icns = (...elements: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = elements.flatMap((part) => [...part]);
  return new Uint8Array([...ascii("icns"), ...u32(body.length + 8), ...body]);
};

describe("scanner icns TOC records match its elements (Apple Icon Image format: TOC records give element type and size) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an icns whose TOC records match its elements", () => {
    expect(wellFormedImage("a.icns", icns(toc(record("ic07", ic07.length)), ic07))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(toc(record("ic07", ic07.length), record("ic08", ic08.length)), ic07, ic08))).toBe("icns");
  });
  it("admits an icns with no TOC unchanged", () => {
    expect(wellFormedImage("a.icns", icns(ic07))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(ic07, ic08))).toBe("icns");
  });
  it("rejects an icns whose TOC gives an element the wrong size", () => {
    expect(wellFormedImage("a.icns", icns(toc(record("ic07", ic07.length + 8)), ic07))).toBeNull();
    expect(wellFormedImage("a.icns", icns(toc(record("ic07", pngBody.length)), ic07))).toBeNull();
  });
  it("rejects an icns whose TOC names an element that is not present", () => {
    expect(wellFormedImage("a.icns", icns(toc(record("ic08", ic08.length)), ic07))).toBeNull();
    expect(wellFormedImage("a.icns", icns(toc(record("ic07", ic07.length), record("ic07", ic07.length)), ic07))).toBeNull();
  });
});
