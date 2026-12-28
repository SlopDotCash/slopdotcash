// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// PNG chunk ordering/multiplicity: sBIT (a singleton, "Multiple: No") records the significant bits of the source
// data, so it must precede PLTE (when a palette is present) and IDAT,
// like the other chunks that describe how the image data is presented.
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const chunk = (type: string, data: ReadonlyArray<number>): Uint8Array => {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  bytes.set(new TextEncoder().encode(type), 4);
  bytes.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of bytes.subarray(4, 8 + data.length)) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  view.setUint32(8 + data.length, (crc ^ 0xffffffff) >>> 0);
  return bytes;
};
const ihdr = (color: number) => chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, color, 0, 0, 0]);
const sbit = chunk("sBIT", [8, 8, 8]);
const sbit4 = chunk("sBIT", [4, 4, 4]);
const plte = chunk("PLTE", [0, 0, 0, 255, 255, 255]);
const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0, 0, 0, 2, 0, 1]);
const iend = chunk("IEND", []);
const png = (...parts: ReadonlyArray<Uint8Array>): Uint8Array => {
  const bytes = new Uint8Array(8 + parts.reduce((sum, part) => sum + part.length, 0));
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let offset = 8;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
};

describe('scanner PNG sBIT ordering (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when sBIT precedes PLTE and IDAT", () => {
    // No sBIT, sBIT before PLTE, and sBIT with no palette are all fine.
    expect(wellFormedImage("a.png", png(ihdr(3), plte, idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(ihdr(3), sbit, plte, idat, iend))).toBe("png");
    expect(wellFormedImage("a.png", png(ihdr(2), sbit, idat, iend))).toBe("png");
    // Other ancillary chunks may still follow IDAT.
    expect(wellFormedImage("a.png", png(ihdr(2), idat, chunk("tEXt", [0x6b, 0, 0x76]), iend))).toBe("png");
    // sBIT after the palette or after the image data is not.
    expect(wellFormedImage("a.png", png(ihdr(3), plte, sbit, idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr(3), plte, idat, sbit, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr(2), idat, sbit, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr(2), idat, idat, sbit, iend))).toBeNull();
    // sBIT is a singleton ("Multiple: No"): a second sBIT, even before
    // PLTE/IDAT and with conflicting counts, is not well-formed.
    expect(wellFormedImage("a.png", png(ihdr(3), sbit, sbit4, plte, idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr(2), sbit, sbit4, idat, iend))).toBeNull();
    expect(wellFormedImage("a.png", png(ihdr(2), sbit, chunk("tEXt", [0x6b, 0, 0x76]), sbit, idat, iend))).toBeNull();
  });
});
