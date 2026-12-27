// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const woff2 = (length: number, totalCompressedSize: number): Uint8Array => {
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4632);
  view.setUint32(4, 0x00010000);
  view.setUint32(8, length);
  view.setUint16(12, 1);
  view.setUint32(20, totalCompressedSize);
  return bytes;
};

describe('scanner woff2 compressed size (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a woff2 font as media only when its compressed data block fits in the file", () => {
    expect(wellFormedImage("a.woff2", woff2(64, 16))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2(48, 0))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2(64, 17))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(64, 9999))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2(48, 1))).toBeNull();
  });
});
