// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedWebm } from "../src/scanner/inspect/documents.ts";

const ebml = (id: ReadonlyArray<number>, body: ReadonlyArray<number>): number[] => [...id, 0x40 | (body.length >> 8), body.length & 0xff, ...body];
const SEEKHEAD = [0x11, 0x4d, 0x9b, 0x74];
const TRACKS = [0x16, 0x54, 0xae, 0x6b];
const webm = (...parts: ReadonlyArray<number>[]): Uint8Array =>
  Uint8Array.from([...ebml([0x1a, 0x45, 0xdf, 0xa3], ebml([0x42, 0x82], [...new TextEncoder().encode("webm")])), ...ebml([0x18, 0x53, 0x80, 0x67], parts.flat())]);

describe('scanner webm SeekHead element (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a webm as media only when it carries at most one SeekHead element", () => {
    expect(wellFormedWebm(webm(ebml(TRACKS, [0])))).toBe(true);
    expect(wellFormedWebm(webm(ebml(SEEKHEAD, [0]), ebml(TRACKS, [0])))).toBe(true);
    expect(wellFormedWebm(webm(ebml(SEEKHEAD, [0]), ebml(SEEKHEAD, [0]), ebml(TRACKS, [0])))).toBe(false);
    expect(wellFormedWebm(webm(ebml(SEEKHEAD, [0]), ebml(TRACKS, [0]), ebml(SEEKHEAD, [0])))).toBe(false);
    expect(wellFormedWebm(webm(ebml(SEEKHEAD, [0]), ebml(SEEKHEAD, [0]), ebml(SEEKHEAD, [0]), ebml(TRACKS, [0])))).toBe(false);
  });
});
