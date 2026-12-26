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
// An MP4 whose emsg box (when present) holds the given body before moov/mdat.
const mp4 = (emsgBody: number[] | null): Uint8Array =>
  new Uint8Array([...ftyp, ...(emsgBody === null ? [] : box("emsg", emsgBody)), ...moov, ...mdat]);
const u32 = (n: number): number[] => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
// EventMessageBox version 0: fullbox header, scheme_id_uri and value as
// null-terminated strings, then timescale, presentation_time_delta,
// event_duration and id (four 32-bit fields), then message_data.
const v0 = (scheme = "urn:x", value = "", tail = 16, message: number[] = []): number[] => [
  0, 0, 0, 0, ...asc(scheme), 0, ...asc(value), 0, ...new Array<number>(tail).fill(0), ...message,
];
// Version 1: fullbox header, timescale, 64-bit presentation_time,
// event_duration and id, then the two strings, then message_data.
const v1 = (scheme = "urn:x", value = "", message: number[] = []): number[] => [
  1, 0, 0, 0, ...u32(1000), 0, 0, 0, 0, 0, 0, 0, 5, ...u32(10), ...u32(7),
  ...asc(scheme), 0, ...asc(value), 0, ...message,
];

describe('scanner mp4 emsg body (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists an mp4 as media only when its emsg box holds a whole event message", () => {
    expect(wellFormedImage("a.mp4", mp4(null))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(v0()))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(v0("urn:x", "v", 16, [9, 9])))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(v1()))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4(v1("urn:x", "", [1])))).toBe("mp4");
    expect(wellFormedImage("a.mp4", mp4([]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([0, 0, 0]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([2, 0, 0, 0, ...v0().slice(4)]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([0, 0, 0, 0, ...asc("urn:x")]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([0, 0, 0, 0, ...asc("urn:x"), 0, ...asc("v")]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(v0("")))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(v0("urn:x", "", 15)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(v0("urn:x", "", 0)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(v1().slice(0, 23)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(v1().slice(0, 24)))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4([...v1().slice(0, 24), ...asc("urn:x"), 0]))).toBeNull();
    expect(wellFormedImage("a.mp4", mp4(v1("")))).toBeNull();
  });
});
