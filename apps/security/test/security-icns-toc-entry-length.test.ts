// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const be = (n: number): number[] => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const asc = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));
const entry = (type: string, body: number[]): number[] => [...asc(type), ...be(8 + body.length), ...body];
const icon = entry("icp4", asc("ARGB"));
// An ICNS whose TOC element precedes one ARGB icon element. Each TOC record
// is an element type (4 bytes) plus its size (4 bytes).
const icns = (toc: number[]): Uint8Array => {
  const body = [...entry("TOC ", toc), ...icon];
  return new Uint8Array([...asc("icns"), ...be(8 + body.length), ...body]);
};
const record = [...asc("icp4"), ...be(12)];

describe('scanner icns toc entry length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an icns as media only when its TOC body holds whole type-and-size records", () => {
    expect(wellFormedImage("a.icns", new Uint8Array([...asc("icns"), ...be(8 + icon.length), ...icon]))).toBe("icns");
    expect(wellFormedImage("a.icns", icns([]))).toBe("icns");
    expect(wellFormedImage("a.icns", icns(record))).toBe("icns");
    expect(wellFormedImage("a.icns", icns([...record, ...record]))).toBe("icns");
    expect(wellFormedImage("a.icns", icns([0]))).toBeNull();
    expect(wellFormedImage("a.icns", icns([0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.icns", icns([...record, 0]))).toBeNull();
    expect(wellFormedImage("a.icns", icns([...record, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
  });
});
