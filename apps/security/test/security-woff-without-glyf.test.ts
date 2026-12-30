// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WOFF 1.0 / OpenType): a WOFF file wraps an OpenType
// font, and its flavor field carries the sfnt version of the wrapped
// font. For a TrueType-flavored font (flavor 0x00010000 or "true"),
// "glyf" (glyph outline data) is a required table: it holds the
// outlines every glyph is drawn from. A TrueType-flavored WOFF with
// no "glyf" is not a complete font. A CFF-flavored font (flavor
// "OTTO") carries its outlines in "CFF " instead and needs no "glyf".
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const be32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const be16 = (value: number): number[] => [(value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));

// Minimal WOFF: 44-byte header, 20-byte directory entries, table data
// (zero bytes) laid out back to back at 4-byte-aligned offsets.
const woff = (flavor: number, tags: ReadonlyArray<string>): Uint8Array => {
  const directoryEnd = 44 + 20 * tags.length;
  let offset = directoryEnd;
  const entries: number[][] = [];
  const bodies: number[][] = [];
  for (const tag of tags) {
    entries.push([...ascii(tag), ...be32(offset), ...be32(4), ...be32(4), ...be32(0)]);
    bodies.push([0, 0, 0, 0]);
    offset += 4;
  }
  const header = [
    ...ascii("wOFF"), ...be32(flavor), ...be32(offset), ...be16(tags.length), ...be16(0),
    ...be32(offset), ...be16(1), ...be16(0), ...be32(0), ...be32(0), ...be32(0), ...be32(0), ...be32(0),
  ];
  return new Uint8Array([...header, ...entries.flat(), ...bodies.flat()]);
};

const TRUE_TYPE = 0x00010000;
const TRUE_TAG = 0x74727565; // "true"
const OTTO = 0x4f54544f; // "OTTO"

describe("scanner WOFF without glyf table (OpenType required table glyf) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a TrueType-flavored WOFF carrying head and glyf", () => {
    expect(wellFormedImage("a.woff", woff(TRUE_TYPE, ["head", "glyf"]))).toBe("woff");
  });
  it("admits a 'true'-flavored WOFF carrying glyf", () => {
    expect(wellFormedImage("a.woff", woff(TRUE_TAG, ["glyf", "head"]))).toBe("woff");
  });
  it("admits a CFF-flavored WOFF with no glyf", () => {
    expect(wellFormedImage("a.woff", woff(OTTO, ["head", "CFF "]))).toBe("woff");
  });
  it("rejects a TrueType-flavored WOFF with head alone", () => {
    expect(wellFormedImage("a.woff", woff(TRUE_TYPE, ["head"]))).toBeNull();
  });
  it("rejects a TrueType-flavored WOFF with loca and maxp but no glyf", () => {
    expect(wellFormedImage("a.woff", woff(TRUE_TYPE, ["head", "loca", "maxp"]))).toBeNull();
  });
  it("rejects a 'true'-flavored WOFF with no glyf", () => {
    expect(wellFormedImage("a.woff", woff(TRUE_TAG, ["head", "name"]))).toBeNull();
  });
  it("rejects duplicate glyf tables", () => {
    expect(wellFormedImage("a.woff", woff(TRUE_TYPE, ["glyf", "glyf"]))).toBeNull();
  });
});
