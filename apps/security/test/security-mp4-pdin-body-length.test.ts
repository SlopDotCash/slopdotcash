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
// An MP4 whose pdin box (when present) holds the given body before moov/mdat.
const mp4 = (pdinBody: number[] | null): Uint8Array =>
  new Uint8Array([...ftyp, ...(pdinBody === null ? [] : box("pdin", pdinBody)), ...moov, ...mdat]);
// ProgressiveDownloadInfoBox body: version/flags, then (rate, initial_delay)
// 32-bit pairs, so 4 + 8n bytes with at least one pair and version 0.
const pdin = (pairs: number, extra = 0, version = 0): number[] => {
  const body = new Array<number>(4 + 8 * pairs + extra).fill(0);
  body[0] = version;
  return body;
};

describe('scanner mp4 pdin body length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an mp4 as media only when its pdin box holds whole rate/delay pairs", () => {
    expect(wellFormedImage("a.mp4", mp4(null))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(pdin(1)))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(pdin(2)))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(pdin(0)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(pdin(1).slice(0, 11)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(pdin(1, 1)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(pdin(1, 4)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(pdin(1, 0, 1)))).toBeNull();
  });
});
