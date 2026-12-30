// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (Apple Icon Image format, icns elements): an icns file is a
// sequence of typed elements, and the optional "icnV" element carries the
// file's single version value. A file carrying two "icnV" elements has two
// competing version values and is not a well-formed icns, wherever the
// second one sits. An icns with one or no "icnV" element is unchanged.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const be32 = (value: number): number[] => [(value >> 24) & 0xff, (value >> 16) & 0xff, (value >> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const element = (type: string, body: ReadonlyArray<number>): number[] => [...ascii(type), ...be32(body.length + 8), ...body];
// icp4 icon element carrying an ARGB body; icnV carrying one version value.
const icon = element("icp4", ascii("ARGB"));
const version = element("icnV", be32(1));
const icns = (...elements: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => {
  const body = elements.flatMap((part) => [...part]);
  return new Uint8Array([...ascii("icns"), ...be32(body.length + 8), ...body]);
};

describe("scanner icns carries a single version element (Apple Icon Image format: the optional \"icnV\" element is the file's one version value) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an icns with one icnV element, and one with none", () => {
    expect(wellFormedImage("a.icns", icns(version, icon))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(icon, version))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(icon))).toBe("icns");
  });
  it("rejects an icns carrying two icnV elements", () => {
    expect(wellFormedImage("a.icns", icns(version, version, icon))).toBeNull();
    expect(wellFormedImage("a.icns", icns(version, icon, version))).toBeNull();
    expect(wellFormedImage("a.icns", icns(icon, version, version))).toBeNull();
  });
});
