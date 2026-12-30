// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ISO/IEC 14496-12, ISO base media file format): a movie
// fragment (moof) only describes samples through its track fragments; the
// sample data itself is carried in mdat boxes. An MP4 with a moof but no
// mdat anywhere contains no media data at all, so it is not well-formed media.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const box = (type: string, payload: ReadonlyArray<number>): number[] => {
  const size = 8 + payload.length;
  return [0, 0, (size >> 8) & 0xff, size & 0xff, ...[...type].map((c) => c.charCodeAt(0)), ...payload];
};
const ftyp = box("ftyp", [..."isom"].map((c) => c.charCodeAt(0)).concat([0, 0, 2, 0], [..."isom"].map((c) => c.charCodeAt(0))));
const moov = box("moov", [0, 0, 0, 0]);
const moof = box("moof", [0, 0, 0, 0]);
const mdat = box("mdat", [1, 2, 3, 4]);
const mp4 = (...boxes: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array(boxes.flatMap((b) => [...b]));

describe("scanner MP4 movie fragment carries sample data (ISO/IEC 14496-12: moof describes samples, mdat carries them) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits an MP4 whose fragments come with an mdat", () => {
    expect(wellFormedImage("a.mp4", mp4(ftyp, moov, mdat))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(ftyp, moov, moof, mdat))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(ftyp, moov, moof, mdat, moof, mdat))).toBe("mp4");
  });
  it("rejects an MP4 with a moof but no mdat", () => {
    expect(wellFormedImage("a.mp4", mp4(ftyp, moov, moof))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(ftyp, moov, moof, moof))).toBeNull();
  });
});
