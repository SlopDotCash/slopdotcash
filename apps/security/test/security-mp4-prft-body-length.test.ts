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
// An MP4 whose prft box (when present) holds the given body before moov/mdat.
const mp4 = (prftBody: number[] | null): Uint8Array =>
  new Uint8Array([...ftyp, ...(prftBody === null ? [] : box("prft", prftBody)), ...moov, ...mdat]);
const body = (version: number, length: number): number[] => [version, ...new Array<number>(length - 1).fill(0)];

describe('scanner mp4 prft body length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an mp4 as media only when its prft box holds the version-sized producer reference time", () => {
    expect(wellFormedImage("a.mp4", mp4(null))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(body(0, 20)))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(body(1, 24)))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(body(0, 19)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(body(0, 21)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(body(1, 20)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(body(2, 20)))).toBeNull();
  });
});
