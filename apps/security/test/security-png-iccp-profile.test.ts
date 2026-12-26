// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// PNG iCCP: a 1-79 byte printable Latin-1 profile name (no leading, trailing
// or consecutive spaces), a null separator, a compression-method byte that
// must be 0, then the compressed ICC profile.
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: ReadonlyArray<number>): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};
const uint32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const chunk = (tag: string, data: ReadonlyArray<number>): number[] => {
  const body = [...[...tag].map((char) => char.charCodeAt(0)), ...data];
  return [...uint32(data.length), ...body, ...uint32(crc32(body))];
};
const text = (value: string): number[] => [...value].map((char) => char.charCodeAt(0));
const png = (iccp: ReadonlyArray<number> | null): Uint8Array => {
  const ihdr = chunk("IHDR", [...uint32(1), ...uint32(1), 8, 2, 0, 0, 0]);
  const profile = iccp === null ? [] : chunk("iCCP", iccp);
  const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]);
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...profile, ...idat, ...chunk("IEND", [])]);
};
const valid = [...text("ICC profile"), 0, 0, 0x78, 0x9c, 0x63, 0x00];

describe('scanner PNG iCCP profile (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when its iCCP chunk carries a named compressed profile", () => {
    expect(wellFormedImage("a.png", png(valid))).toBe("png");
    expect(wellFormedImage("a.png", png(null))).toBe("png");
    expect(wellFormedImage("a.png", png([...text("x"), 0, 0, 1]))).toBe("png");
    expect(wellFormedImage("a.png", png([]))).toBeNull();
    expect(wellFormedImage("a.png", png(text("ICC profile")))).toBeNull();
    expect(wellFormedImage("a.png", png([0, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.png", png([...text("a".repeat(80)), 0, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.png", png([...text(" ICC"), 0, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.png", png([...text("ICC "), 0, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.png", png([...text("ICC  profile"), 0, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.png", png([0x49, 0x01, 0, 0, 1]))).toBeNull();
    expect(wellFormedImage("a.png", png([...text("ICC"), 0, 1, 0x78]))).toBeNull();
    expect(wellFormedImage("a.png", png([...text("ICC"), 0, 0]))).toBeNull();
    expect(wellFormedImage("a.png", png([...text("ICC"), 0]))).toBeNull();
  });
});
