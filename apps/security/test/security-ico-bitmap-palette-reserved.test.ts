// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Minimal 1x1 ICO wrapping an 8-bit bitmap with a two-entry palette. Each
// palette entry is an RGBQUAD (blue, green, red, reserved) and the reserved
// byte must be zero.
const ico = (reserved: ReadonlyArray<number>): Uint8Array => {
  const bitmap = new Uint8Array(56);
  const view = new DataView(bitmap.buffer);
  view.setUint32(0, 40, true); // BITMAPINFOHEADER size
  view.setInt32(4, 1, true); // width
  view.setInt32(8, 2, true); // height (XOR mask + AND mask)
  view.setUint16(12, 1, true); // planes
  view.setUint16(14, 8, true); // bit count
  view.setUint32(32, 2, true); // colours used
  bitmap.set([0, 0, 0, reserved[0] ?? 0, 255, 255, 255, reserved[1] ?? 0], 40);
  const header = new Uint8Array(22);
  const head = new DataView(header.buffer);
  head.setUint16(2, 1, true); // type: icon
  head.setUint16(4, 1, true); // image count
  header.set([1, 1, 0, 0], 6); // entry width, height, colour count, reserved
  head.setUint16(10, 1, true); // entry planes
  head.setUint16(12, 8, true); // entry bit count
  head.setUint32(14, bitmap.length, true);
  head.setUint32(18, header.length, true);
  return new Uint8Array([...header, ...bitmap]);
};

describe('scanner ICO bitmap palette (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an ICO as media only when every bitmap palette reserved byte is zero", () => {
    expect(wellFormedImage("a.ico", ico([0, 0]))).toBe("ico");
    expect(wellFormedImage("a.ico", ico([1, 0]))).toBeNull();
    expect(wellFormedImage("a.ico", ico([0, 0xff]))).toBeNull();
  });
});
