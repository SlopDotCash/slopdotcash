// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// 1x1 8bpp ICO: ICONDIR + one ICONDIRENTRY + BITMAPINFOHEADER DIB (height
// doubled for the XOR and AND masks) + palette + XOR row + AND row.
// biClrImportant (uint32 at DIB offset 36) counts the palette colours
// required to display the bitmap, so it cannot exceed the palette size:
// biClrUsed when set, otherwise 2^biBitCount.
const le32 = (value: number): number[] => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff];
const ico = (used: number, important: number): Uint8Array => {
  const palette = 4 * (used === 0 ? 256 : used);
  const dib = new Array<number>(40 + palette + 4 + 4).fill(0);
  dib.splice(0, 4, ...le32(40)); // biSize
  dib.splice(4, 4, ...le32(1)); // biWidth
  dib.splice(8, 4, ...le32(2)); // biHeight
  dib[12] = 1; // biPlanes
  dib[14] = 8; // biBitCount
  dib.splice(32, 4, ...le32(used)); // biClrUsed
  dib.splice(36, 4, ...le32(important)); // biClrImportant
  return new Uint8Array([0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 1, 0, 8, 0, ...le32(dib.length), ...le32(22), ...dib]);
};

describe('scanner ICO bitmap important colours (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an ICO as media only when biClrImportant fits its palette", () => {
    expect(wellFormedImage("a.ico", ico(2, 0))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(2, 2))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(2, 3))).toBeNull();
    expect(wellFormedImage("a.ico", ico(2, 0xffffffff))).toBeNull();
    expect(wellFormedImage("a.ico", ico(0, 256))).toBe("ico");
    expect(wellFormedImage("a.ico", ico(0, 257))).toBeNull();
  });
});
