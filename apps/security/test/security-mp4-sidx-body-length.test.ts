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
// An MP4 whose sidx box (when present) holds the given body before moov/mdat.
const mp4 = (sidxBody: number[] | null): Uint8Array =>
  new Uint8Array([...ftyp, ...(sidxBody === null ? [] : box("sidx", sidxBody)), ...moov, ...mdat]);
// SegmentIndexBox body: version/flags, reference_ID, timescale, earliest_presentation_time
// and first_offset (32-bit each in version 0, 64-bit in version 1), reserved,
// reference_count, then 12 bytes per reference.
const sidx = (version: number, count: number, entries: number, extra = 0): number[] => {
  const base = version === 1 ? 32 : 24;
  const body = new Array<number>(base + 12 * entries + extra).fill(0);
  body[0] = version;
  body[11] = 1; // timescale
  body[base - 2] = (count >> 8) & 0xff;
  body[base - 1] = count & 0xff;
  return body;
};

describe('scanner mp4 sidx body length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an mp4 as media only when its sidx box holds the version-sized segment index", () => {
    expect(wellFormedImage("a.mp4", mp4(null))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(sidx(0, 0, 0)))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(sidx(0, 1, 1)))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(sidx(1, 0, 0)))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(sidx(1, 2, 2)))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4((() => { const b = sidx(0, 0, 0); b[3] = 1; return b; })()))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4((() => { const b = sidx(0, 0, 0); b[11] = 0; return b; })()))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(sidx(0, 0, 0).slice(0, 23)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(sidx(0, 0, 0, 1)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(sidx(0, 1, 0)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(sidx(0, 0, 1)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(sidx(1, 0, 0).slice(0, 24)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(sidx(2, 0, 0)))).toBeNull();
  });
});
