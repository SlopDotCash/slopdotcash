// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (ISO/IEC 14496-12, meta box): the meta box is a FullBox whose
// child boxes shall include exactly one hdlr handler box declaring how its
// metadata is to be interpreted; a meta box with no hdlr, or two, declares
// metadata with no (or an ambiguous) handler, so it is not a complete MP4.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const u32 = (value: number): number[] => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));
const box = (type: string, body: number[]): number[] => [...u32(8 + body.length), ...ascii(type), ...body];
const wideBox = (type: string, body: number[]): number[] => [...u32(1), ...ascii(type), ...u32(0), ...u32(16 + body.length), ...body];
const ftyp = box("ftyp", [...ascii("isom"), ...u32(512), ...ascii("isom")]);
const moov = box("moov", []);
const mdat = box("mdat", [0, 0, 0, 0]);
const hdlr = box("hdlr", new Array<number>(24).fill(0));
const meta = (children: number[][]): Uint8Array => new Uint8Array([...ftyp, ...box("meta", [...u32(0), ...children.flat()]), ...moov, ...mdat]);
const metaRaw = (body: number[]): Uint8Array => new Uint8Array([...ftyp, ...box("meta", body), ...moov, ...mdat]);
const noMeta = new Uint8Array([...ftyp, ...moov, ...mdat]);

describe("scanner MP4 meta without hdlr (ISO/IEC 14496-12 meta box: exactly one hdlr handler box) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits the complete form", () => {
    expect(wellFormedImage("a.mp4", meta([hdlr]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", meta([hdlr, box("free", [0, 0, 0, 0])]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", meta([box("free", [0, 0, 0, 0]), hdlr]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", meta([wideBox("hdlr", new Array<number>(24).fill(0))]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", noMeta)).toBe("mp4");
  });
  it("rejects the incomplete form", () => {
    expect(wellFormedImage("a.mp4", metaRaw([]))).toBeNull();
    expect(wellFormedImage("a.mp4", metaRaw(u32(0)))).toBeNull();
    expect(wellFormedImage("a.mp4", meta([box("free", [0, 0, 0, 0])]))).toBeNull();
    expect(wellFormedImage("a.mp4", meta([hdlr, hdlr]))).toBeNull();
    expect(wellFormedImage("a.mp4", metaRaw([...u32(0), ...u32(999), ...ascii("hdlr")]))).toBeNull();
    expect(wellFormedImage("a.mp4", metaRaw([...u32(0), ...u32(4), ...ascii("hdlr"), ...u32(0)]))).toBeNull();
  });
});
