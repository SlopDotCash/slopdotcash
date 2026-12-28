// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const chunk = (type: string, data: ReadonlyArray<number>): Array<number> => {
  const body = [...type].map((char) => char.charCodeAt(0)).concat(data);
  let crc = 0xffffffff;
  for (const byte of body) crc = (crcTable[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  crc = (crc ^ 0xffffffff) >>> 0;
  const length = data.length;
  return [(length >> 24) & 0xff, (length >> 16) & 0xff, (length >> 8) & 0xff, length & 0xff, ...body, (crc >> 24) & 0xff, (crc >> 16) & 0xff, (crc >> 8) & 0xff, crc & 0xff];
};
// An APNG acTL (animation control) chunk must appear before the IDAT
// chunks; one placed after the image data does not describe an animation.
const png = (actl: "none" | "before" | "after"): Uint8Array => {
  const ihdr = chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
  const actlChunk = chunk("acTL", [0, 0, 0, 1, 0, 0, 0, 0]);
  const idat = chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x62, 0x00, 0x00, 0x00, 0x04, 0x00, 0x01]);
  const iend = chunk("IEND", []);
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...ihdr,
    ...(actl === "before" ? actlChunk : []),
    ...idat,
    ...(actl === "after" ? actlChunk : []),
    ...iend,
  ]);
};

describe('scanner PNG APNG acTL before IDAT (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a PNG as media only when acTL precedes the image data", () => {
    expect(wellFormedImage("a.png", png("none"))).toBe("png");
    expect(wellFormedImage("a.png", png("before"))).toBe("png");
    expect(wellFormedImage("a.png", png("after"))).toBeNull();
  });
});
