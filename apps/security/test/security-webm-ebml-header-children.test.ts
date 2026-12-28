// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedWebm } from "../src/scanner/inspect/documents.ts";

const ebml = (id: ReadonlyArray<number>, body: ReadonlyArray<number>): number[] => [...id, 0x40 | (body.length >> 8), body.length & 0xff, ...body];
const DOCTYPE = ebml([0x42, 0x82], [...new TextEncoder().encode("webm")]);
const TRACKS = ebml([0x16, 0x54, 0xae, 0x6b], [0]);
const webm = (...header: ReadonlyArray<number>[]): Uint8Array =>
  Uint8Array.from([...ebml([0x1a, 0x45, 0xdf, 0xa3], header.flat()), ...ebml([0x18, 0x53, 0x80, 0x67], TRACKS)]);

describe('scanner webm EBML header children (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a webm as media only when its EBML header carries header elements", () => {
    expect(wellFormedWebm(webm(DOCTYPE))).toBe(true);
    expect(wellFormedWebm(webm(ebml([0x42, 0x86], [1]), DOCTYPE, ebml([0x42, 0x87], [2]), ebml([0xec], [0])))).toBe(true);
    expect(wellFormedWebm(webm(DOCTYPE, ebml([0x1f, 0x43, 0xb6, 0x75], [0])))).toBe(false);
    expect(wellFormedWebm(webm(DOCTYPE, TRACKS))).toBe(false);
    expect(wellFormedWebm(webm(ebml([0x19, 0x41, 0xa4, 0x69], [0]), DOCTYPE))).toBe(false);
  });
});
