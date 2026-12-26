// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 1x1 32bpp ICO: ICONDIR + one entry + BITMAPINFOHEADER DIB (height doubled
// for the XOR and AND masks). biPlanes is the uint16 at DIB offset 12 and
// the BITMAPINFOHEADER spec requires it to be exactly 1.
const le32 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff];
const dib = (planes: number): number[] => {
  const body = new Array<number>(44).fill(0);
  body.splice(0, 4, ...le32(40)); // biSize
  body.splice(4, 4, ...le32(1)); // biWidth
  body.splice(8, 4, ...le32(2)); // biHeight
  body[12] = planes & 0xff;
  body[13] = (planes >> 8) & 0xff; // biPlanes
  body[14] = 32; // biBitCount
  return body;
};
const ico = (planes: number): Uint8Array =>
  new Uint8Array([0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 32, 0, ...le32(44), ...le32(22), ...dib(planes)]);

describe('scanner ico bitmap planes (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an ICO as media only when its bitmap header declares exactly one plane", () => {
    expect(wellFormedImage("a.ico", ico(1))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(0))).toBeNull();
    expect(wellFormedImage("a.ico", ico(2))).toBeNull();
    expect(wellFormedImage("a.ico", ico(256))).toBeNull();
    expect(wellFormedImage("a.ico", ico(65535))).toBeNull();
  });
});
