// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ISO/IEC 14496-12, SegmentIndexBox): an sidx box is a
// FullBox whose version field is 0 or 1; version 0 carries 32-bit
// earliest_presentation_time and first_offset fields and version 1 carries
// the 64-bit forms. No other version is defined, so an sidx declaring one
// cannot be read as written and such a file is not a well-formed MP4.
// Versions 0 and 1 remain well-formed.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const be32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const box = (type: string, body: ReadonlyArray<number>): number[] => [...be32(8 + body.length), ...ascii(type), ...body];
const ftyp = box("ftyp", [...ascii("isom"), ...be32(0), ...ascii("isom")]);
const moov = box("moov", []);
const mdat = box("mdat", [0]);
// sidx body: version, flags, reference_ID, timescale, presentation time and
// first offset (32-bit in version 0, 64-bit in version 1), reserved, count.
const sidx = (version: number): number[] =>
  box("sidx", [version, 0, 0, 0, ...be32(1), ...be32(1000), ...be32(0), ...(version === 0 ? [] : be32(0)), ...be32(0), ...(version === 0 ? [] : be32(0)), 0, 0, 0, 0]);
const mp4 = (...boxes: ReadonlyArray<ReadonlyArray<number>>): Uint8Array => new Uint8Array(boxes.flatMap((part) => [...part]));

describe("scanner MP4 sidx version is 0 or 1 (ISO/IEC 14496-12 SegmentIndexBox: version 0 or 1, no other version defined) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an MP4 whose sidx declares version 0 or 1", () => {
    expect(wellFormedImage("a.mp4", mp4(ftyp, sidx(0), moov, mdat))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(ftyp, sidx(1), moov, mdat))).toBe("mp4");
  });

  it("admits an MP4 with no sidx unchanged", () => {
    expect(wellFormedImage("a.mp4", mp4(ftyp, moov, mdat))).toBe("mp4");
  });

  it("rejects an MP4 whose sidx declares an undefined version", () => {
    expect(wellFormedImage("a.mp4", mp4(ftyp, sidx(2), moov, mdat))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(ftyp, sidx(255), moov, mdat))).toBeNull();
  });
});
