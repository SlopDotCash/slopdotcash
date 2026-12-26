// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// Font tables are disjoint byte ranges: the WOFF 1.0 specification requires
// rejecting a file whose table offsets and lengths indicate overlapping
// ranges, and sfnt table records likewise name separate tables.
const encoder = new TextEncoder();

function sfnt(tables: ReadonlyArray<readonly [string, number, number]>, total: number): Uint8Array {
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, tables.length);
  tables.forEach(([tag, offset, length], index) => {
    bytes.set(encoder.encode(tag), 12 + 16 * index);
    view.setUint32(12 + 16 * index + 8, offset);
    view.setUint32(12 + 16 * index + 12, length);
  });
  return bytes;
}

function woff(tables: ReadonlyArray<readonly [string, number, number]>, total: number): Uint8Array {
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x774f4646);
  view.setUint32(4, 0x00010000);
  view.setUint32(8, total);
  view.setUint16(12, tables.length);
  tables.forEach(([tag, offset, length], index) => {
    bytes.set(encoder.encode(tag), 44 + 20 * index);
    view.setUint32(44 + 20 * index + 4, offset);
    view.setUint32(44 + 20 * index + 8, length);
    view.setUint32(44 + 20 * index + 12, length);
  });
  return bytes;
}

describe("font table overlap", () => {
  it("accepts disjoint sfnt and woff tables", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 44, 54], ["name", 100, 8]], 108))).toBe("sfnt");
    expect(wellFormedImage("a.woff", woff([["head", 84, 16], ["name", 100, 8]], 108))).toBe("woff");
  });

  it("rejects overlapping sfnt tables", () => {
    expect(wellFormedImage("a.ttf", sfnt([["head", 44, 54], ["name", 44, 8]], 98))).toBeNull();
    expect(wellFormedImage("a.ttf", sfnt([["head", 44, 54], ["name", 96, 8]], 104))).toBeNull();
  });

  it("rejects overlapping woff tables", () => {
    expect(wellFormedImage("a.woff", woff([["head", 84, 16], ["name", 84, 8]], 100))).toBeNull();
    expect(wellFormedImage("a.woff", woff([["head", 84, 16], ["name", 96, 8]], 104))).toBeNull();
  });
});
