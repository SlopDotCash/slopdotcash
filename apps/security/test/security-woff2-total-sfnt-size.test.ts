// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// WOFF2: 48-byte header; numTables at bytes 12..13 and totalSfntSize at
// bytes 16..19. totalSfntSize is the size of the uncompressed sfnt: the
// 12-byte sfnt header, 16 bytes of directory per table, and each table's
// data padded to a 4-byte boundary, so it can never be smaller than
// 12 + 16 * numTables and is always a multiple of 4.
const woff2 = (numTables: number, totalSfntSize: number): Uint8Array => {
  const bytes = new Uint8Array(48);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4632);
  view.setUint32(4, 0x00010000);
  view.setUint32(8, bytes.length);
  view.setUint16(12, numTables);
  view.setUint32(16, totalSfntSize);
  return bytes;
};

describe('scanner WOFF2 totalSfntSize (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WOFF2 font as media only when totalSfntSize can hold its sfnt header and directory", () => {
    for (const numTables of [1, 2, 10]) {
      const minimum = 12 + 16 * numTables;
      expect(wellFormedImage("a.woff2", woff2(numTables, minimum))).toBe("woff2");
      expect(wellFormedImage("a.woff2", woff2(numTables, minimum + 72))).toBe("woff2");
      expect(wellFormedImage("a.woff2", woff2(numTables, 0))).toBeNull();
      expect(wellFormedImage("a.woff2", woff2(numTables, minimum - 4))).toBeNull();
      expect(wellFormedImage("a.woff2", woff2(numTables, minimum + 1))).toBeNull();
      expect(wellFormedImage("a.woff2", woff2(numTables, minimum + 2))).toBeNull();
      expect(wellFormedImage("a.woff2", woff2(numTables, minimum + 3))).toBeNull();
    }
  });
});
