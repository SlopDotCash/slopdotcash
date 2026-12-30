// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF 1.0 / OpenType): a WOFF file wraps an OpenType
// font, and "post" (PostScript) is a required table in every OpenType
// font, TrueType- and CFF-flavored alike. Every "post" version starts
// with the same 32-byte header (version, italicAngle,
// underlinePosition, underlineThickness, isFixedPitch, and the four
// memory fields), so a "post" whose original (uncompressed) length is
// under 32 bytes does not hold even that header. A WOFF with no
// "post" is not a complete font.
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

describe("scanner WOFF without post table (OpenType required table post) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WOFF carrying head and a full post header", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }, { tag: "post", compLength: 32, origLength: 32 }]))).toBe("woff");
  });
  it("admits a WOFF with post first in the directory", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "post", compLength: 32, origLength: 32 }, { tag: "head" }]))).toBe("woff");
  });
  it("admits a post compressed below its 32-byte original length", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }, { tag: "post", compLength: 4, origLength: 32 }]))).toBe("woff");
  });
  it("rejects a WOFF with head alone", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }]))).toBeNull();
  });
  it("rejects a WOFF with no post among other tables", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }, { tag: "maxp" }, { tag: "name" }]))).toBeNull();
  });
  it("rejects a post shorter than its 32-byte header", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }, { tag: "post", compLength: 31, origLength: 31 }]))).toBeNull();
  });
  it("rejects an empty post table", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "head" }, { tag: "post", compLength: 0, origLength: 0 }]))).toBeNull();
  });
  it("rejects duplicate post tables", () => {
    expect(wellFormedImage("a.woff", woff([{ tag: "post", compLength: 32, origLength: 32 }, { tag: "post", compLength: 32, origLength: 32 }]))).toBeNull();
  });
});
