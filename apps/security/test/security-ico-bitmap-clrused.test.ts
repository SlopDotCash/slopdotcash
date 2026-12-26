// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const ico = (depth: number, clrUsed: number): Uint8Array => {
  const palette = depth > 8 ? 0 : 4 * (clrUsed === 0 ? 2 ** depth : clrUsed);
  const dib = new Uint8Array(40 + palette + 4 * Math.ceil(depth / 32) + 4);
  const view = new DataView(dib.buffer);
  view.setUint32(0, 40, true);
  view.setInt32(4, 1, true);
  view.setInt32(8, 2, true);
  view.setUint16(12, 1, true);
  view.setUint16(14, depth, true);
  view.setUint32(32, clrUsed, true);
  const out = new Uint8Array(22 + dib.length);
  const header = new DataView(out.buffer);
  header.setUint16(2, 1, true);
  header.setUint16(4, 1, true);
  out[6] = 1;
  out[7] = 1;
  header.setUint16(10, 1, true);
  header.setUint16(12, depth, true);
  header.setUint32(14, dib.length, true);
  header.setUint32(18, 22, true);
  out.set(dib, 22);
  return out;
};

describe("ICO bitmap biClrUsed", () => {
  it.each([
    ["8bpp, clrUsed 0 (default 256)", ico(8, 0), "ico"],
    ["8bpp, clrUsed 16", ico(8, 16), "ico"],
    ["1bpp, clrUsed 2", ico(1, 2), "ico"],
    ["24bpp, clrUsed 0", ico(24, 0), "ico"],
    ["8bpp, clrUsed 257", ico(8, 257), null],
    ["4bpp, clrUsed 17", ico(4, 17), null],
    ["1bpp, clrUsed 3", ico(1, 3), null],
    ["8bpp, clrUsed 512", ico(8, 512), null],
  ] as const)("%s", (_name, bytes, want) => {
    expect(wellFormedImage("a.ico", bytes)).toBe(want);
  });
});
