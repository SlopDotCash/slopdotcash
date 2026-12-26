// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const element = (id: ReadonlyArray<number>, payload: ReadonlyArray<number>): number[] => {
  if (payload.length >= 127) throw new Error("fixture element too large for a one-byte size");
  return [...id, 0x80 | payload.length, ...payload];
};
const text = (value: string): number[] => [...new TextEncoder().encode(value)];
const ebml = element([0x1a, 0x45, 0xdf, 0xa3], element([0x42, 0x82], text("webm")));
const entry = (number: number, type: number, codec: string): number[] =>
  element([0xae], [...element([0xd7], [number]), ...element([0x83], [type]), ...element([0x86], text(codec))]);
const tracks = (entries: ReadonlyArray<number>): number[] => element([0x16, 0x54, 0xae, 0x6b], entries);
const cluster = (blocks: ReadonlyArray<number>): number[] => element([0x1f, 0x43, 0xb6, 0x75], blocks);
const frame = (track: number): number[] => element([0xa3], [0x80 | track, 0, 0, 0x80, 0]);
const webm = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([...ebml, ...element([0x18, 0x53, 0x80, 0x67], parts.flat())]);
const sized = (id: ReadonlyArray<number>, payload: ReadonlyArray<number>): number[] => {
  const size: number[] = [];
  let rest = payload.length;
  for (let index = 0; index < 4; index += 1) { size.unshift(rest % 256); rest = Math.floor(rest / 256); }
  size[0] = (size[0] ?? 0) | 0x10;
  return [...id, ...size, ...payload];
};

describe('scanner WebM structure (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebM as media only when a declared WebM track carries a frame", () => {
    expect(wellFormedImage("a.webm", webm(tracks(entry(1, 1, "V_VP9")), cluster(frame(1))))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(tracks(entry(1, 2, "A_OPUS")), cluster(frame(1))))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(tracks([])))).toBeNull();
    expect(wellFormedImage("a.webm", webm(tracks(element([0xae], []))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(tracks(entry(1, 1, "V_VP9"))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(tracks(entry(1, 1, "V_VP9")), cluster([])))).toBeNull();
    expect(wellFormedImage("a.webm", webm(tracks(entry(1, 1, "V_MPEG4/ISO/AVC")), cluster(frame(1))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(tracks(entry(1, 2, "V_VP9")), cluster(frame(1))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(tracks(entry(1, 1, "V_VP9")), cluster(frame(2))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(tracks(entry(0, 1, "V_VP9")), cluster(frame(0))))).toBeNull();
    expect(wellFormedImage("a.webm", webm(tracks([...entry(1, 1, "V_VP9"), ...entry(1, 2, "A_OPUS")]), cluster(frame(1))))).toBeNull();
    const oversized = sized([0x18, 0x53, 0x80, 0x67], [...sized([0x16, 0x54, 0xae, 0x6b], sized([0xae], [...element([0xd7], [1]), ...element([0x83], [1]), ...sized([0x86], Array.from({ length: 200_000 }, () => 0x41))])), ...cluster(frame(1))]);
    expect(wellFormedImage("a.webm", new Uint8Array([...ebml, ...oversized]))).toBeNull();
  });
});
