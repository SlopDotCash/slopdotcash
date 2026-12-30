// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (Apple Icon Image format, icns elements): an icns file is a
// sequence of typed elements, and the optional "TOC " element is the file's
// single table of contents listing its elements. A file carrying two "TOC "
// elements has two competing tables of contents and is not a well-formed
// icns, wherever the second one sits. An icns with one or no "TOC " element
// is unchanged.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const be32 = (value: number): number[] => [(value >> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const element = (type: string, body: ReadonlyArray<number>): number[] => [...ascii(type), ...be32(body.length + 8), ...body];
// icp4 icon element carrying an ARGB body; TOC listing that one element.
const icon = element("icp4", ascii("ARGB"));
const toc = element("TOC ", [...ascii("icp4"), ...be32(icon.length)]);
const icns = (...elements: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = elements.flatMap((part) => [...part]);
  return new Uint8Array([...ascii("icns"), ...be32(body.length + 8), ...body]);
};

describe("scanner icns carries a single table of contents (Apple Icon Image format: the optional \"TOC \" element is the file's one table of contents) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an icns with one TOC element, and one with none", () => {
    expect(wellFormedImage("a.icns", icns(toc, icon))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(icon, toc))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(icon))).toBe("icns");
  });
  it("rejects an icns carrying two TOC elements", () => {
    expect(wellFormedImage("a.icns", icns(toc, toc, icon))).toBeNull();
    expect(wellFormedImage("a.icns", icns(toc, icon, toc))).toBeNull();
    expect(wellFormedImage("a.icns", icns(icon, toc, toc))).toBeNull();
  });
});
