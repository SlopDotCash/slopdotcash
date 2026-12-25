// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const utf8 = (text: string): number[] => [...new TextEncoder().encode(text)];
const box = (type: string, body: number[]): number[] => {
  const size = body.length + 8;
  return [size >>> 24, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff, ...utf8(type), ...body];
};
const zeroSizeBox = (type: string, body: number[]): number[] => [0, 0, 0, 0, ...utf8(type), ...body];

const ftyp = box("ftyp", [...utf8("isom"), 0, 0, 2, 0, ...utf8("isom")]);
const moov = box("moov", box("mvhd", new Array<number>(100).fill(0)));

describe('scanner MP4 structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an MP4 whose last box carries size zero, which ISO BMFF defines as extending to the end of the file", () => {
    expect(wellFormedImage("a.mp4", new Uint8Array([...ftyp, ...moov, ...zeroSizeBox("mdat", [1, 2, 3])]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", new Uint8Array([...ftyp, ...box("mdat", [1, 2, 3]), ...zeroSizeBox("moov", box("mvhd", new Array<number>(100).fill(0)))]))).toBe("mp4");
  });

  it("still refuses a zero-size padding box hiding more than the padding text limit", () => {
    expect(wellFormedImage("a.mp4", new Uint8Array([...ftyp, ...moov, ...box("mdat", [1, 2, 3]), ...zeroSizeBox("free", new Array<number>(400).fill(65))]))).toBeNull();
  });
});
