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
// An MP4 whose meta box (when present) holds the given body before moov/mdat.
const mp4 = (metaBody: number[] | null): Uint8Array =>
  new Uint8Array([...ftyp, ...(metaBody === null ? [] : box("meta", metaBody)), ...moov, ...mdat]);

describe('scanner mp4 meta fullbox (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an mp4 as media only when its meta box holds the four-byte fullbox header", () => {
    expect(wellFormedImage("a.mp4", mp4(null))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([0, 0, 0, 0]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([0, 0, 0, 0, 1]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([0]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([0, 0, 0]))).toBeNull();
  });
});
