// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ISO/IEC 14496-12, ProducerReferenceTimeBox): prft is a
// FullBox whose version is 0 or 1; the two versions lay out the media_time
// field differently, and no other version is defined. An MP4 whose prft
// declares an undefined version, or truncates the FullBox header, cannot be
// read as written and is not well-formed media; version 0, version 1, and
// files without prft remain well-formed.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const box = (type: string, body: number[]): number[] => [...u32(8 + body.length), ...ascii(type), ...body];
// ftyp + optional prft body + moov + mdat.
const mp4 = (prftBody: number[] | null): Uint8Array =>
  new Uint8Array([
    ...box("ftyp", [...ascii("isom"), ...u32(0)]),
    ...(prftBody === null ? [] : box("prft", prftBody)),
    ...box("moov", []),
    ...box("mdat", []),
  ]);

describe("scanner MP4 prft version is 0 or 1 (ISO/IEC 14496-12 ProducerReferenceTimeBox) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an MP4 whose prft declares a defined version, or none", () => {
    expect(wellFormedImage("a.mp4", mp4([0, 0, 0, 0]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([1, 0, 0, 0]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(null))).toBe("mp4");
  });

  it("rejects an MP4 whose prft declares an undefined version or truncates the FullBox header", () => {
    expect(wellFormedImage("a.mp4", mp4([2, 0, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([255, 0, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([0, 0, 0]))).toBeNull();
  });
});
