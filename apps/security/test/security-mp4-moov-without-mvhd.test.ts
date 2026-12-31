// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ISO BMFF, movie box): the moov box shall contain exactly
// one mvhd movie header box declaring the presentation timescale and
// duration; a moov with no mvhd is not a complete MP4.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const box = (type: string, body: number[]): number[] => {
  const size = body.length + 8;
  return [(size >>> 24) & 0xff, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff, ...[...type].map((char) => char.charCodeAt(0)), ...body];
};
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const ftyp = box("ftyp", [...ascii("isom"), 0, 0, 2, 0, ...ascii("isom")]);
const mvhd = box("mvhd", new Array<number>(100).fill(0));
const trak = box("trak", []);
const mp4 = (children: number[][]): Uint8Array => new Uint8Array([...ftyp, ...box("moov", children.flat()), ...box("mdat", [1, 2, 3])]);

describe("scanner MP4 moov without mvhd (ISO BMFF movie box: mvhd is required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.mp4", mp4([mvhd]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([trak, mvhd]))).toBe("mp4");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.mp4", mp4([]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([trak]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([box("free", [0, 0, 0, 0])]))).toBeNull();
  });
});
