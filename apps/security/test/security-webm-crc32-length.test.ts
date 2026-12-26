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

  it("rejects a CRC-32 element that is not four bytes nested in a master element or the EBML header", () => {
    const trackEntry = el([0xae], [0]);
    const nested = (crcBody: number[]): Uint8Array =>
      new Uint8Array([...header, ...el([0x18, 0x53, 0x80, 0x67], el([0x16, 0x54, 0xae, 0x6b], [...el([0xbf], crcBody), ...trackEntry]))]);
    expect(wellFormedImage("a.webm", nested([1, 2, 3, 4]))).toBe("webm");
    expect(wellFormedImage("a.webm", nested([0]))).toBeNull();
    expect(wellFormedImage("a.webm", nested([1, 2, 3]))).toBeNull();
    const inInfo = new Uint8Array([...header, ...el([0x18, 0x53, 0x80, 0x67], [...el([0x15, 0x49, 0xa9, 0x66], el([0xbf], [0])), ...tracks])]);
    expect(wellFormedImage("a.webm", inInfo)).toBeNull();
    // Fail closed past the depth cap: a one-byte CRC-32 nested in more than
    // sixteen master elements must not slip through unexamined.
    let deep = el([0xbf], [0]);
    for (let wrap = 0; wrap < 20; wrap += 1) deep = el([0xae], deep);
    const deepNested = new Uint8Array([...header, ...el([0x18, 0x53, 0x80, 0x67], el([0x16, 0x54, 0xae, 0x6b], deep))]);
    expect(wellFormedImage("a.webm", deepNested)).toBeNull();
    const inHeader = new Uint8Array([...el([0x1a, 0x45, 0xdf, 0xa3], [...el([0xbf], [0]), ...el([0x42, 0x82], asc("webm"))]), ...el([0x18, 0x53, 0x80, 0x67], tracks)]);
    expect(wellFormedImage("a.webm", inHeader)).toBeNull();
  });
});
