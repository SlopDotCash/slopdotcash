// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const asc = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));
const box = (type: string, body: number[] = []): number[] => {
  const size = 8 + body.length;
  return [size >>> 24, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff, ...asc(type), ...body];
};
const ftyp = box("ftyp", [...asc("isom"), 0, 0, 0, 0, ...asc("isom")]);
const mdat = box("mdat", [0, 0, 0, 1]);
// An MP4 whose moov box holds the given payload.
const mp4 = (moovBody: number[]): Uint8Array => new Uint8Array([...ftyp, ...box("moov", moovBody), ...mdat]);
const mvhd = box("mvhd", new Array(100).fill(0));
const trak = box("trak", box("mdia"));

describe('scanner mp4 empty moov (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an mp4 as media only when its moov box holds a trak box", () => {
    expect(wellFormedImage("a.mp4", mp4([...mvhd, ...trak]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(trak))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(mvhd))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([0xff, 0xff, 0xff, 0xff]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([0, 0, 0, 16, ...asc("trak")]))).toBeNull();
  });
});
