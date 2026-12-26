// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const asc = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));
const box = (type: string, body: number[]): number[] => {
  const size = 8 + body.length;
  return [(size >>> 24) & 0xff, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff, ...asc(type), ...body];
};
const ftyp = box("ftyp", [...asc("isom"), 0, 0, 2, 0, ...asc("isom")]);
const moov = box("moov", box("mvhd", new Array<number>(100).fill(0)));
const mdat = box("mdat", [1, 2, 3]);
// An MP4 whose styp box (when present) holds the given body before moov/mdat.
const mp4 = (stypBody: number[] | null): Uint8Array =>
  new Uint8Array([...ftyp, ...(stypBody === null ? [] : box("styp", stypBody)), ...moov, ...mdat]);
// SegmentTypeBox body: major_brand, minor_version, then compatible_brands,
// each four bytes, so at least eight bytes and a whole number of brands.
const styp = (brands: number, extra = 0): number[] => [
  ...asc("isom"),
  0,
  0,
  0,
  1,
  ...Array.from({ length: brands }, () => asc("isom")).flat(),
  ...new Array<number>(extra).fill(0),
];

describe('scanner mp4 styp brand length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an mp4 as media only when its styp box holds whole brands", () => {
    expect(wellFormedImage("a.mp4", mp4(null))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(styp(0)))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(styp(1)))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(styp(2)))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(asc("isom")))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(styp(0).slice(0, 7)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(styp(1, 1)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(styp(0, 2)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(styp(1, 2)))).toBeNull();
  });
});
