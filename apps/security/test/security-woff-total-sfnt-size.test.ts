// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// WOFF: 44-byte header, then 20-byte directory entries
// (tag, offset, compLength, origLength, origChecksum), then table data.
// totalSfntSize (header bytes 16..19) is the size of the uncompressed sfnt:
// the 12-byte sfnt header, 16 bytes of directory per table, and each table's
// origLength padded to a 4-byte boundary.
const woff = (tables: ReadonlyArray<readonly [string, number]>, totalSfntSize: number): Uint8Array => {
  let offset = 44 + 20 * tables.length;
  const entries = tables.map(([tag, orig]) => {
    const entry = { tag, offset, orig };
    offset += orig;
    return entry;
  });
  const bytes = new Uint8Array(offset);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4646);
  view.setUint32(4, 0x00010000);
  view.setUint32(8, offset);
  view.setUint16(12, tables.length);
  view.setUint32(16, totalSfntSize);
  entries.forEach((entry, index) => {
    const at = 44 + 20 * index;
    bytes.set([...entry.tag].map((char) => char.charCodeAt(0)), at);
    view.setUint32(at + 4, entry.offset);
    view.setUint32(at + 8, entry.orig);
    view.setUint32(at + 12, entry.orig);
  });
  return bytes;
};

describe('scanner woff totalSfntSize (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a woff as media only when totalSfntSize matches its table directory", () => {
    // One table of origLength 5: 12 + 16 + align4(5) = 36.
    expect(wellFormedImage("a.woff", woff([["head", 5]], 36))).toBe("woff");
    expect(wellFormedImage("a.woff", woff([["head", 5]], 0))).toBeNull();
    expect(wellFormedImage("a.woff", woff([["head", 5]], 33))).toBeNull();
    expect(wellFormedImage("a.woff", woff([["head", 5]], 35))).toBeNull();
    expect(wellFormedImage("a.woff", woff([["head", 5]], 37))).toBeNull();
    // Two tables of origLength 8 and 3: 12 + 32 + 8 + align4(3) = 56.
    expect(wellFormedImage("a.woff", woff([["head", 8], ["name", 3]], 56))).toBe("woff");
    expect(wellFormedImage("a.woff", woff([["head", 8], ["name", 3]], 55))).toBeNull();
    expect(wellFormedImage("a.woff", woff([["head", 8], ["name", 3]], 57))).toBeNull();
    expect(wellFormedImage("a.woff", woff([["head", 8], ["head", 3]], 56))).toBeNull();
  });
});
