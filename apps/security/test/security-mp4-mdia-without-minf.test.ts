// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ISO BMFF, media box): the mdia box shall contain a minf
// media information box; an mdia with no minf is not a complete MP4.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const box = (type: string, body: number[]): number[] => {
  const size = body.length + 8;
  return [(size >>> 24) & 0xff, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff, ...[...type].map((char) => char.charCodeAt(0)), ...body];
};
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const ftyp = box("ftyp", [...ascii("isom"), 0, 0, 2, 0, ...ascii("isom")]);
const mvhd = box("mvhd", new Array<number>(100).fill(0));
const tkhd = box("tkhd", new Array<number>(92).fill(0));
const mdhd = box("mdhd", new Array<number>(24).fill(0));
const hdlr = box("hdlr", new Array<number>(24).fill(0));
const minf = box("minf", []);
const mdia = (children: number[][]): number[] => box("mdia", children.flat());
const trak = (children: number[][]): number[] => box("trak", children.flat());
const mp4 = (children: number[][]): Uint8Array => new Uint8Array([...ftyp, ...box("moov", children.flat()), ...box("mdat", [1, 2, 3])]);

describe("scanner MP4 mdia without minf (ISO BMFF media box: minf is required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([mdhd, hdlr, minf])])]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([minf, mdhd, hdlr])])]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([mdhd, hdlr, minf])]), trak([tkhd, mdia([mdhd, hdlr, minf])])]))).toBe("mp4");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([])])]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([mdhd, hdlr])])]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([mdhd, hdlr, minf])]), trak([tkhd, mdia([mdhd, hdlr])])]))).toBeNull();
  });
});
