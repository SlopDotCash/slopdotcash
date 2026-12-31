// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ISO BMFF, data information box): the dinf box shall
// contain a dref data reference box; a dinf with no dref is not a
// complete MP4.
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
const vmhd = box("vmhd", new Array<number>(12).fill(0));
const smhd = box("smhd", new Array<number>(8).fill(0));
const dref = box("dref", [0, 0, 0, 0, 0, 0, 0, 0]);
const dinf = (children: number[][]): number[] => box("dinf", children.flat());
const stsd = box("stsd", [0, 0, 0, 0, 0, 0, 0, 1]);
const stts = box("stts", [0, 0, 0, 0, 0, 0, 0, 0]);
const stsc = box("stsc", [0, 0, 0, 0, 0, 0, 0, 0]);
const stbl = (children: number[][]): number[] => box("stbl", children.flat());
const minf = (children: number[][]): number[] => box("minf", children.flat());
const mdia = (children: number[][]): number[] => box("mdia", children.flat());
const trak = (children: number[][]): number[] => box("trak", children.flat());
const mp4 = (children: number[][]): Uint8Array => new Uint8Array([...ftyp, ...box("moov", children.flat()), ...box("mdat", [1, 2, 3])]);

describe("scanner MP4 dinf without dref (ISO BMFF data information box: dref is required) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([mdhd, hdlr, minf([vmhd, dinf([dref]), stbl([stsd, stts])])])])]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([mdhd, hdlr, minf([vmhd, dinf([stsc, dref]), stbl([stsd, stts])])])])]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([mdhd, hdlr, minf([vmhd, dinf([dref]), stbl([stsd, stts])])])]), trak([tkhd, mdia([mdhd, hdlr, minf([vmhd, dinf([dref]), stbl([stsd, stts])])])])]))).toBe("mp4");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([mdhd, hdlr, minf([vmhd, dinf([]), stbl([stsd, stts])])])])]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([mdhd, hdlr, minf([vmhd, dinf([stbl([stsd])]), stbl([stsd, stts])])])])]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([mvhd, trak([tkhd, mdia([mdhd, hdlr, minf([vmhd, dinf([dref]), stbl([stsd, stts])])])]), trak([tkhd, mdia([mdhd, hdlr, minf([vmhd, dinf([]), stbl([stsd, stts])])])])]))).toBeNull();
  });
});
