// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

interface Header {
  flavor?: number;
  totalSfnt?: number;
  compressed?: number;
  metaOffset?: number;
  metaLength?: number;
  privOffset?: number;
  privLength?: number;
  payload?: number;
}

const woff2 = ({ flavor = 0x00010000, totalSfnt = 100, compressed = 10, metaOffset = 0, metaLength = 0, privOffset = 0, privLength = 0, payload = 16 }: Header = {}): Uint8Array => {
  const bytes = new Uint8Array(48 + payload);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4632);
  view.setUint32(4, flavor);
  view.setUint32(8, bytes.length);
  view.setUint16(12, 1);
  view.setUint32(16, totalSfnt);
  view.setUint32(20, compressed);
  view.setUint32(28, metaOffset);
  view.setUint32(32, metaLength);
  view.setUint32(40, privOffset);
  view.setUint32(44, privLength);
  return bytes;
};

describe('scanner WOFF2 structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WOFF2 as media only when its header names a font flavor and data that fits the file", () => {
    expect(wellFormedImage("a.woff2", woff2())).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2({ flavor: 0x4f54544f }))).toBe("woff2");
    expect(wellFormedImage("a.woff2", woff2({ flavor: 0, totalSfnt: 0, compressed: 0, payload: 0 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2({ flavor: 0xdeadbeef }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2({ totalSfnt: 0 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2({ compressed: 9999 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2({ metaOffset: 60, metaLength: 100 }))).toBeNull();
    expect(wellFormedImage("a.woff2", woff2({ privOffset: 10, privLength: 4 }))).toBeNull();
  });
});
