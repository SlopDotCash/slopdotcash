// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const box = (type: string, body: number[]): number[] => {
  const size = 8 + body.length;
  return [(size >>> 24) & 0xff, (size >> 16) & 0xff, (size >> 8) & 0xff, size & 0xff, ...[...type].map((c) => c.charCodeAt(0)), ...body];
};
const brand = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));
// An ftyp box followed by empty moov and mdat boxes.
const mp4 = (body: number[]): Uint8Array => new Uint8Array([...box("ftyp", body), ...box("moov", []), ...box("mdat", [])]);

describe('scanner mp4 ftyp brand length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an mp4 as media only when its ftyp body holds a major brand, a minor version, and whole compatible brands", () => {
    expect(wellFormedImage("a.mp4", mp4([...brand("isom"), 0, 0, 0, 0]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([...brand("isom"), 0, 0, 0, 0, ...brand("iso2")]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(brand("isom")))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([...brand("isom"), 0]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([...brand("isom"), 0, 0, 0, 0, 0]))).toBeNull();
  });
});
