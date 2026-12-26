// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A 96-byte WOFF2 font: the 48-byte header, a one-entry table directory
// (2 bytes) and 14 compressed bytes, so the font data ends at 64 and the
// metadata/private blocks can point into the 32 bytes after it. Each
// block is [offset, length], and the metadata block also carries its
// uncompressed length.
const woff2 = (meta: [number, number, number], priv: [number, number]): Uint8Array => {
  const bytes = new Uint8Array(96);
  const view = new DataView(bytes.buffer);
  bytes.set([0x77, 0x4f, 0x46, 0x32], 0);
  bytes.set([0, 1, 0, 0], 4);
  view.setUint32(8, 96);
  view.setUint32(20, 14);
  bytes.set([0, 16], 48);
  view.setUint16(12, 1);
  view.setUint32(28, meta[0]);
  view.setUint32(32, meta[1]);
  view.setUint32(36, meta[2]);
  view.setUint32(40, priv[0]);
  view.setUint32(44, priv[1]);
  return bytes;
};

describe('scanner woff2 metadata/private blocks (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a woff2 as media only when its metadata and private blocks are consistent and disjoint", () => {
    expect(wellFormedImage("a.woff2", woff2([0, 0, 0], [0, 0]))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2([64, 16, 40], [0, 0]))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2([0, 0, 0], [64, 16]))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2([64, 16, 40], [80, 16]))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2([64, 16, 0], [0, 0]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([0, 0, 40], [0, 0]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([64, 16, 40], [72, 16]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([64, 32, 40], [80, 8]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([88, 16, 40], [0, 0]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([0, 0, 0], [32, 16]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([64, 0, 0], [0, 0]))).toBeNull();
    // Blocks aliasing the table directory or compressed data are not
    // metadata/private blocks, however consistent they otherwise look.
    expect(wellFormedImage("a.woff2", woff2([48, 16, 40], [0, 0]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([0, 0, 0], [56, 8]))).toBeNull();
  });
});
