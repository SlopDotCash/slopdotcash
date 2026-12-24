// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { mediaOf, noKind, videoKind } from "../src/collect/evidence/media.ts";

function hexBytes(hex: string): Uint8Array {
  return Uint8Array.from({ length: hex.length / 2 }, (_, index) => Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16));
}

function concatBytes(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((offset, part) => {
    bytes.set(part, offset);
    return offset + part.length;
  }, 0);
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

function simpleBlock(track: number, size: number): Uint8Array {
  const payload = new Uint8Array(size).fill(0x5a);
  payload.set([0x80 | track, 0, 0, 0x80]);
  return element("a3", payload);
}

const header = element("1a45dfa3", element("4282", new TextEncoder().encode("webm")));
const tracks = element(
  "1654ae6b",
  element(
    "ae",
    concatBytes([
      element("83", Uint8Array.of(1)),
      element("e0", concatBytes([element("b0", Uint8Array.of(0x07, 0x80)), element("ba", Uint8Array.of(0x04, 0x38))])),
    ]),
  ),
);
const firstCluster = element("1f43b675", concatBytes([element("e7", Uint8Array.of(0)), simpleBlock(1, 4000)]));
const secondCluster = element("1f43b675", concatBytes([element("e7", Uint8Array.of(0x13, 0x88)), simpleBlock(1, 4000)]));
const body = concatBytes([tracks, firstCluster, secondCluster]);
const recording = concatBytes([header, hexBytes("18538067"), ebmlSize(body.length), body]);
const secondClusterAt = header.length + 4 + ebmlSize(body.length).length + tracks.length + firstCluster.length;

describe("points WebM segment end", () => {
  it("refuses a complete response cut exactly at a cluster boundary or carrying trailing bytes", () => {
    expect(mediaOf(recording, true).kind).toBe(videoKind);
    expect(mediaOf(recording.subarray(0, secondClusterAt), false).kind).toBe(videoKind);
    expect(mediaOf(recording.subarray(0, secondClusterAt), true).kind).toBe(noKind);
    expect(mediaOf(concatBytes([recording, Uint8Array.of(0)]), true).kind).toBe(noKind);
  });
});
