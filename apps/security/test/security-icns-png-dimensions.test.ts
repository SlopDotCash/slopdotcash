// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (bytes: number[]) => {
  let c = 0xffffffff;
  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (tag: string, data: number[]) => {
  const body = [...[...tag].map((c) => c.charCodeAt(0)), ...data];
  return [...u32(data.length), ...body, ...u32(crc(body))];
};
const png = (width: number, height = width) => [
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...chunk("IHDR", [...u32(width), ...u32(height), 8, 2, 0, 0, 0]),
  ...chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0, 0, 0, 4, 0, 1]),
  ...chunk("IEND", []),
];
const entry = (type: string, body: number[]) => [...[...type].map((c) => c.charCodeAt(0)), ...u32(body.length + 8), ...body];
const icns = (...entries: number[][]) => {
  const body = entries.flat();
  return new Uint8Array([105, 99, 110, 115, ...u32(body.length + 8), ...body]);
};

describe("icns png dimensions", () => {
  it("accepts PNG entries whose IHDR side matches the entry type", () => {
    expect(wellFormedImage("a.icns", icns(entry("ic07", png(128))))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(entry("icp4", png(16))))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(entry("ic10", png(1024))))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(entry("ic11", png(32))))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(entry("icp4", png(16)), entry("ic07", png(128)), entry("ic14", png(512))))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(entry("ic04", [65, 82, 71, 66, 0, 0, 0, 0])))).toBe("icns");
  });

  it("rejects PNG entries whose IHDR side disagrees with the entry type", () => {
    expect(wellFormedImage("a.icns", icns(entry("ic07", png(16))))).toBeNull();
    expect(wellFormedImage("a.icns", icns(entry("ic07", png(129))))).toBeNull();
    expect(wellFormedImage("a.icns", icns(entry("ic07", png(128, 64))))).toBeNull();
    expect(wellFormedImage("a.icns", icns(entry("icp4", png(128))))).toBeNull();
    expect(wellFormedImage("a.icns", icns(entry("ic10", png(512))))).toBeNull();
    expect(wellFormedImage("a.icns", icns(entry("ic11", png(16))))).toBeNull();
    expect(wellFormedImage("a.icns", icns(entry("ic14", png(256))))).toBeNull();
    expect(wellFormedImage("a.icns", icns(entry("icp4", png(16)), entry("ic08", png(128))))).toBeNull();
    expect(wellFormedImage("a.icns", icns(entry("ic06", png(16))))).toBeNull();
    expect(wellFormedImage("a.icns", icns(entry("ic06", png(128))))).toBeNull();
  });
});
