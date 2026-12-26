// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// EBML element with a one-byte vint size (payloads here are all < 127 bytes).
const el = (id: number[], body: number[]): number[] => [...id, 0x80 | body.length, ...body];
const asc = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));
const header = el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], asc("webm")));
// A WebM whose Segment holds one Tracks element with the given payload.
const webm = (tracksBody: number[]): Uint8Array =>
  new Uint8Array([...header, ...el([0x18, 0x53, 0x80, 0x67], el([0x16, 0x54, 0xae, 0x6b], tracksBody))]);
// One TrackEntry holding TrackNumber (0xd7) = 1.
const trackEntry = el([0xae], el([0xd7], [1]));

describe('scanner webm empty tracks (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a webm as media only when its Tracks element holds a TrackEntry", () => {
    expect(wellFormedImage("a.webm", webm(trackEntry))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([...el([0xec], []), ...trackEntry]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([]))).toBeNull();
    expect(wellFormedImage("a.webm", webm(el([0xec], [])))).toBeNull();
    expect(wellFormedImage("a.webm", webm([0xff, 0xff]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([0xae, 0x85, 0xd7, 0x81]))).toBeNull();
  });
});
