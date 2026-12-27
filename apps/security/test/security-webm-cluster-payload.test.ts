// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

// EBML element with a one-byte vint size (payloads here are all < 127 bytes).
const el = (id: number[], body: number[]): number[] => [...id, 0x80 | body.length, ...body];
const head = el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], [...new TextEncoder().encode("webm")]));
const tracks = el([0x16, 0x54, 0xae, 0x6b], el([0xae], el([0xd7], [1])));
const segment = (...parts: number[][]): Uint8Array => new Uint8Array([...head, ...el([0x18, 0x53, 0x80, 0x67], parts.flat())]);
const simpleBlockCluster = el([0x1f, 0x43, 0xb6, 0x75], el([0xa3], [0x81, 0, 0, 0x80, 1, 2, 3]));
const blockGroupCluster = el([0x1f, 0x43, 0xb6, 0x75], el([0xa0], el([0xa1], [0x81, 0, 0, 0x80, 1])));
const timestampOnlyCluster = el([0x1f, 0x43, 0xb6, 0x75], el([0xe7], [0]));

describe('scanner WebM cluster payload (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("lists a WebM as media only when a Cluster carries a block", () => {
    expect(wellFormedImage("a.webm", segment(tracks, simpleBlockCluster))).toBe("webm");
    expect(wellFormedImage("a.webm", segment(tracks, blockGroupCluster))).toBe("webm");
    expect(wellFormedImage("a.webm", segment(tracks))).toBeNull();
    expect(wellFormedImage("a.webm", segment(tracks, timestampOnlyCluster))).toBeNull();
  });
});
