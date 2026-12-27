// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// A WOFF2 header is 48 bytes and is followed by one table directory entry
// per numTables table. Every entry carries at least a flags byte and a
// UIntBase128 origLength, so a file shorter than 48 + 2 * numTables cannot
// hold the directory it declares.
const font = (numTables: number, length: number): Uint8Array => {
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4632); // signature "wOF2"
  view.setUint32(4, 0x00010000); // flavor
  view.setUint32(8, length); // length
  view.setUint16(12, numTables);
  return bytes;
};

describe('scanner woff2 table directory (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a woff2 font as media only when its table directory fits in the file", () => {
    expect(wellFormedImage("a.woff2", font(1, 50))).toBe("woff2");
    expect(wellFormedImage("a.woff2", font(4, 64))).toBe("woff2");
    expect(wellFormedImage("a.woff2", font(1, 48))).toBeNull();
    expect(wellFormedImage("a.woff2", font(1, 49))).toBeNull();
    expect(wellFormedImage("a.woff2", font(100, 48))).toBeNull();
    expect(wellFormedImage("a.woff2", font(4, 55))).toBeNull();
  });
});
