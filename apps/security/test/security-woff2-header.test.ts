// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const woff2 = (totalSfntSize: number, totalCompressedSize: number, metaOffset = 0, metaLength = 0): Uint8Array => {
  const bytes = new Uint8Array(64);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4632);
  view.setUint32(4, 0x00010000);
  view.setUint32(8, bytes.length);
  view.setUint16(12, 1);
  view.setUint32(16, totalSfntSize);
  view.setUint32(20, totalCompressedSize);
  view.setUint32(28, metaOffset);
  view.setUint32(32, metaLength);
  return bytes;
};

describe('scanner WOFF2 header (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WOFF2 as media only when its header declares font data inside the file", () => {
    expect(wellFormedImage("a.woff2", woff2(100, 16))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2(0, 16))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(100, 0))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(100, 17))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(100, 16, 60, 8))).toBeNull();
  });
});
