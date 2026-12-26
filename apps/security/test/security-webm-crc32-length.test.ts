// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// EBML element with a one-byte vint size (payloads here are all < 127 bytes).
const el = (id: number[], body: number[]): number[] => [...id, 0x80 | body.length, ...body];
const asc = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));
const header = el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], asc("webm")));
const tracks = el([0x16, 0x54, 0xae, 0x6b], [0]);
// A WebM whose Segment holds the given CRC-32 element (0xbf) before Tracks.
const webm = (crcBody: number[] | null): Uint8Array =>
  new Uint8Array([...header, ...el([0x18, 0x53, 0x80, 0x67], [...(crcBody === null ? [] : el([0xbf], crcBody)), ...tracks])]);

describe('scanner webm crc-32 length (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a webm as media only when its CRC-32 element holds exactly four bytes", () => {
    expect(wellFormedImage("a.webm", webm(null))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([1, 2, 3, 4]))).toBe("webm");
    expect(wellFormedImage("a.webm", webm([]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([0]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([1, 2, 3]))).toBeNull();
    expect(wellFormedImage("a.webm", webm([1, 2, 3, 4, 5]))).toBeNull();
  });
});
