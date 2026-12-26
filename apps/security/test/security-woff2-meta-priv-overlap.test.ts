// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// An 80-byte WOFF2 font: the 48-byte header plus 32 payload bytes the
// metadata/private blocks can point into. Each block is [offset, length],
// and the metadata block also carries its uncompressed length.
const woff2 = (meta: [number, number, number], priv: [number, number]): Uint8Array => {
  const bytes = new Uint8Array(80);
  const view = new DataView(bytes.buffer);
  bytes.set([0x77, 0x4f, 0x46, 0x32], 0);
  bytes.set([0, 1, 0, 0], 4);
  view.setUint32(8, 80);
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
    expect(wellFormedImage("a.woff2", woff2([48, 16, 40], [0, 0]))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2([0, 0, 0], [48, 16]))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2([48, 16, 40], [64, 16]))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2([48, 16, 0], [0, 0]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([0, 0, 40], [0, 0]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([48, 16, 40], [56, 16]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([48, 32, 40], [56, 8]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([96, 16, 40], [0, 0]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([0, 0, 0], [32, 16]))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2([48, 0, 0], [0, 0]))).toBeNull();
  });
});
