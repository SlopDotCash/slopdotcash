// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 1x1 32bpp ICO: ICONDIR + one ICONDIRENTRY + BITMAPINFOHEADER DIB (height
// doubled for the XOR and AND masks). The entry's wPlanes uint16 at entry
// offset 4 must be 0 or 1; the DIB's own biPlanes stays 1 throughout.
const le32 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff];
const dib = (): number[] => {
  const body = new Array<number>(44).fill(0);
  body.splice(0, 4, ...le32(40)); // biSize
  body.splice(4, 4, ...le32(1)); // biWidth
  body.splice(8, 4, ...le32(2)); // biHeight
  body[12] = 1; // biPlanes
  body[14] = 32; // biBitCount
  return body;
};
const ico = (planes: number): Uint8Array =>
  new Uint8Array([0, 0, 1, 0, 1, 0, 1, 1, 0, 0, planes & 0xff, (planes >> 8) & 0xff, 32, 0, ...le32(44), ...le32(22), ...dib()]);

describe('scanner ICO entry planes (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an ICO as media only when its entry declares zero or one color plane", () => {
    expect(wellFormedImage("a.ico", ico(0))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(1))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(2))).toBeNull();
    expect(wellFormedImage("a.ico", ico(256))).toBeNull();
    expect(wellFormedImage("a.ico", ico(0xffff))).toBeNull();
  });
});
