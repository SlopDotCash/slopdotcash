// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const bitmap = (depth: number): Uint8Array => {
  const bytes = new Uint8Array(44);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 40, true);
  view.setInt32(4, 1, true);
  view.setInt32(8, 2, true);
  view.setUint16(12, 1, true);
  view.setUint16(14, depth, true);
  return bytes;
};
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const chunk = (type: string, data: Uint8Array): Uint8Array => {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  let crc = 0xffffffff;
  for (const byte of out.subarray(4, 8 + data.length)) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  view.setUint32(8 + data.length, (crc ^ 0xffffffff) >>> 0);
  return out;
};
const png32 = (colorType = 6): Uint8Array => {
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, 1);
  view.setUint32(4, 1);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", ihdr),
    ...chunk("IDAT", new Uint8Array([0x78, 0x9c, 0x63, 0, 0, 0, 1, 0, 1])),
    ...chunk("IEND", new Uint8Array(0)),
  ]);
};
const ico = (bitCount: number, body: Uint8Array = bitmap(32)): Uint8Array => {
  const bytes = new Uint8Array(22 + body.length);
  const view = new DataView(bytes.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, 1, true);
  bytes[6] = 1;
  bytes[7] = 1;
  view.setUint16(10, 1, true);
  view.setUint16(12, bitCount, true);
  view.setUint32(14, body.length, true);
  view.setUint32(18, 22, true);
  bytes.set(body, 22);
  return bytes;
};

describe('scanner ICO entry structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an ICO as media only when its entry bit count agrees with its image", () => {
    expect(wellFormedImage("a.ico", ico(32))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(0))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(24))).toBeNull();
    expect(wellFormedImage("a.ico", ico(8))).toBeNull();
    expect(wellFormedImage("a.ico", ico(1))).toBeNull();
    expect(wellFormedImage("a.ico", ico(32, png32()))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(24, png32()))).toBeNull();
    // Pillow writes directory bit count 32 for RGB PNG entries too (IHDR depth 24).
    expect(wellFormedImage("a.ico", ico(32, png32(2)))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(24, png32(2)))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(8, png32(2)))).toBeNull();
    expect(wellFormedImage("a.ico", ico(32, png32(0)))).toBeNull();
  });
});
