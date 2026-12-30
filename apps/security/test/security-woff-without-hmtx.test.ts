// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF 1.0 / OpenType): a WOFF file wraps an OpenType
// font, and "hmtx" (Horizontal Metrics) is a required table in every
// OpenType font, TrueType- and CFF-flavored alike. It holds one
// longHorMetric record (advanceWidth + lsb, 4 bytes) per horizontal
// metric, at least one for the .notdef glyph, so an "hmtx" whose
// original (uncompressed) length is under 4 bytes holds no complete
// metric record. A WOFF with no "hmtx" gives no glyph an advance
// width and is not a complete font.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const be32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const be16 = (value: number): number[] => [(value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));

interface TableSpec {
  readonly tag: string;
  readonly compLength?: number;
  readonly origLength?: number;
}

// Minimal WOFF: 44-byte header, 20-byte directory entries, table data
// (zero bytes) laid out back to back at 4-byte-aligned offsets.
const woff = (specs: ReadonlyArray<TableSpec>): Uint8Array => {
  const directoryEnd = 44 + 20 * specs.length;
  let offset = directoryEnd;
  const entries: number[][] = [];
  const bodies: number[][] = [];
  for (const spec of specs) {
    const compLength = spec.compLength ?? 4;
    entries.push([...ascii(spec.tag), ...be32(offset), ...be32(compLength), ...be32(spec.origLength ?? compLength), ...be32(0)]);
    bodies.push(new Array<number>(compLength).fill(0));
    offset += compLength;
    while (offset % 4 !== 0) {
      bodies.push([0]);
      offset += 1;
    }
  }
  const header = [
    ...ascii("wOFF"), ...be32(0x00010000), ...be32(offset), ...be16(specs.length), ...be16(0),
    ...be32(offset), ...be16(1), ...be16(0), ...be32(0), ...be32(0), ...be32(0), ...be32(0), ...be32(0),
  ];
  return new Uint8Array([...header, ...entries.flat(), ...bodies.flat()]);
};

describe("scanner WOFF without hmtx table (OpenType required table hmtx) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF carrying head and hmtx", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }, { tag: "hmtx" }]))).toBe("woff");
  });
  it("admits a WOFF with hmtx first in the directory", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "hmtx" }, { tag: "head" }]))).toBe("woff");
  });
  it("admits an hmtx compressed below its 4-byte original length", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }, { tag: "hmtx", compLength: 2, origLength: 4 }]))).toBe("woff");
  });
  it("rejects a WOFF with head alone", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }]))).toBeNull();
  });
  it("rejects a WOFF with no hmtx among other tables", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }, { tag: "maxp" }, { tag: "name" }]))).toBeNull();
  });
  it("rejects an hmtx shorter than one metric record", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }, { tag: "hmtx", compLength: 3, origLength: 3 }]))).toBeNull();
  });
  it("rejects an empty hmtx table", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }, { tag: "hmtx", compLength: 0, origLength: 0 }]))).toBeNull();
  });
  it("rejects duplicate hmtx tables", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "hmtx" }, { tag: "hmtx" }]))).toBeNull();
  });
});
