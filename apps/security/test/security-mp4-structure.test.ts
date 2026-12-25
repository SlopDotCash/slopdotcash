// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedMp4 } from "../src/scanner/inspect/documents.ts";

const be32 = (value: number) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
const utf8 = (text: string) => [...new TextEncoder().encode(text)];
const box = (type: string, body: ReadonlyArray<number>) => [...be32(8 + body.length), ...utf8(type), ...body];
const ftyp = box("ftyp", [...utf8("isom"), 0, 0, 2, 0, ...utf8("isom")]);
const moov = box("moov", box("mvhd", new Array<number>(100).fill(0)));
const mdat = box("mdat", [1, 2, 3]);

describe('scanner MP4 structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an MP4 as media only when its brand, one movie box and media data name a real video", () => {
    expect(wellFormedMp4(Uint8Array.from([...ftyp, ...moov, ...mdat]))).toBe(true);
    expect(wellFormedMp4(Uint8Array.from([...box("ftyp", []), ...box("moov", []), ...box("mdat", [])]))).toBe(false);
    expect(wellFormedMp4(Uint8Array.from([...box("ftyp", [0, 0, 0, 0, 0, 0, 0, 0]), ...moov, ...mdat]))).toBe(false);
    expect(wellFormedMp4(Uint8Array.from([...ftyp, ...moov, ...moov, ...mdat]))).toBe(false);
    expect(wellFormedMp4(Uint8Array.from([...ftyp, ...box("moov", utf8("hello world!")), ...mdat]))).toBe(false);
    expect(wellFormedMp4(Uint8Array.from([...ftyp, ...box("moov", box("trak", [0, 0, 0, 0])), ...mdat]))).toBe(false);
    expect(wellFormedMp4(Uint8Array.from([...ftyp, ...moov, ...box("mdat", [])]))).toBe(false);
  });
});
