// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const box = (type: string, body: ReadonlyArray<number>): number[] => {
  const size = 8 + body.length;
  return [(size >>> 24) & 0xff, (size >>> 16) & 0xff, (size >>> 8) & 0xff, size & 0xff, ...new TextEncoder().encode(type), ...body];
};
const ftyp = box("ftyp", [...new TextEncoder().encode("isom"), 0, 0, 2, 0, ...new TextEncoder().encode("isom")]);
const moov = box("moov", box("mvhd", new Array<number>(100).fill(0)));
const mdat = box("mdat", [1, 2, 3]);

describe('scanner MP4 structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an MP4 as media only when it carries a single movie box", () => {
    expect(wellFormedImage("a.mp4", new Uint8Array([...ftyp, ...moov, ...mdat]))).toBe("mp4");
    expect(wellFormedImage("a.mp4", new Uint8Array([...ftyp, ...moov, ...mdat, ...moov]))).toBeNull();
    expect(wellFormedImage("a.mp4", new Uint8Array([...ftyp, ...moov, ...moov, ...mdat]))).toBeNull();
  });
});
