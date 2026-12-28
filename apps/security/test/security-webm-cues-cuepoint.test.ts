// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const element = (id: ReadonlyArray<number>, ...body: ReadonlyArray<number>): number[] => [...id, 0x80 | body.length, ...body];
const head = element([0x1a, 0x45, 0xdf, 0xa3], ...element([0x42, 0x82], ..."webm".split("").map((char) => char.charCodeAt(0))));
const tracks = element([0x16, 0x54, 0xae, 0x6b]);
const cueTime = element([0xb3], 0);
const cueTrack = element([0xf7], 1);
const cueClusterPosition = element([0xf1], 0);
const positions = (...body: ReadonlyArray<number>): number[] => element([0xb7], ...body);
const point = (...body: ReadonlyArray<number>): number[] => element([0xbb], ...body);
const cues = (...body: ReadonlyArray<number>): number[] => element([0x1c, 0x53, 0xbb, 0x6b], ...body);
const webm = (...extra: ReadonlyArray<number>): Uint8Array =>
  new Uint8Array([...head, ...element([0x18, 0x53, 0x80, 0x67], ...tracks, ...extra)]);

describe('scanner WebM Cues entries (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebM as media only when Cues carries a complete CuePoint", () => {
    expect(wellFormedImage("a.webm", webm())).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...cues(...point(...cueTime, ...positions(...cueTrack, ...cueClusterPosition)))))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...cues()))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...element([0xec], 0, 0))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...point())))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...point(...cueTime))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...point(...positions(...cueTrack, ...cueClusterPosition)))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...point(...cueTime, ...positions(...cueTrack)))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...point(...cueTime, ...positions(...cueClusterPosition)))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...point(...element([0xb3]), ...positions(...cueTrack, ...cueClusterPosition)))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...point(...cueTime, ...positions(...element([0xf7]), ...cueClusterPosition)))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...point(...cueTime, ...positions(...cueTrack, ...element([0xf1]))))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...point(...element([0xb3]), ...positions(...element([0xf7]), ...element([0xf1]))))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(...cues(...point(...cueTime, ...positions(...cueTrack, ...cueClusterPosition)), ...element([0xec], 0, 0))))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(...cues(...point(...cueTime, ...positions(...cueTrack, ...cueClusterPosition)), ...element([0x4d, 0x80], 0))))).toBeNull();
  });
});
