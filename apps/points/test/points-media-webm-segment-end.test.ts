// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, mediaOf, noKind, videoKind } from "../src/collect/evidence/media.ts";

function hexBytes(hex: string): Uint8Array {
  return Uint8Array.from({ length: hex.length / 2 }, (_, index) => Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16));
}

function concatBytes(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function ebmlSize(length: number): Uint8Array {
  if (length < 0x7f) return Uint8Array.of(0x80 | length);
  if (length < 0x3fff) return Uint8Array.of(0x40 | (length >> 8), length & 0xff);
  return Uint8Array.of(0x10, (length >> 16) & 0xff, (length >> 8) & 0xff, length & 0xff);
}

function element(idHex: string, payload: Uint8Array): Uint8Array {
  return concatBytes([hexBytes(idHex), ebmlSize(payload.length), payload]);
}

const header = element("1a45dfa3", concatBytes([
  element("4286", Uint8Array.of(1)),
  element("42f7", Uint8Array.of(1)),
  element("42f2", Uint8Array.of(4)),
  element("42f3", Uint8Array.of(8)),
  element("4282", new TextEncoder().encode("webm")),
  element("4287", Uint8Array.of(2)),
  element("4285", Uint8Array.of(2)),
]));

const tracks = element("1654ae6b", element("ae", concatBytes([
  element("d7", Uint8Array.of(1)),
  element("73c5", Uint8Array.of(1)),
  element("83", Uint8Array.of(1)),
  element("e0", concatBytes([
    element("b0", Uint8Array.of(0x02, 0x80)),
    element("ba", Uint8Array.of(0x01, 0x68)),
  ])),
])));

const block = new Uint8Array(300).fill(0x5a);
block.set([0x81, 0, 0, 0x80]);
const cluster = element("1f43b675", concatBytes([element("e7", Uint8Array.of(0)), element("a3", block)]));
const segmentPayload = concatBytes([tracks, cluster]);
const knownSegment = element("18538067", segmentPayload);
const unknownSegment = concatBytes([hexBytes("18538067"), Uint8Array.of(0xff), segmentPayload]);
const overrunSegment = concatBytes([hexBytes("18538067"), ebmlSize(segmentPayload.length + 100), segmentPayload]);

describe('WebM segment end (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("requires the Segment to end where the file ends", () => {
    expect(mediaOf(concatBytes([header, knownSegment]), true).kind).toBe(videoKind);
    expect(mediaOf(concatBytes([header, knownSegment]), false).kind).toBe(videoKind);
    expect(mediaOf(concatBytes([header, unknownSegment]), true).kind).toBe(videoKind);
    expect(mediaOf(concatBytes([header, knownSegment, new TextEncoder().encode("GARBAGE!")]), true).kind).toBe(noKind);
    expect(mediaOf(concatBytes([header, knownSegment, new TextEncoder().encode("GARBAGE!")]), false).kind).toBe(noKind);
    expect(mediaOf(concatBytes([header, overrunSegment]), true).kind).toBe(noKind);
    expect(mediaOf(concatBytes([header, overrunSegment]), false).kind).toBe(videoKind);
  });
});
