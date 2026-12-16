// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { mediaOf, noKind, videoKind } from "../src/collect/evidence/media.ts";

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

function blockPayload(firstByte: number): Uint8Array {
  const payload = new Uint8Array(300).fill(0x5a);
  payload.set([firstByte, 0, 0, 0x80]);
  return payload;
}

function webm(clusterChild: Uint8Array): Uint8Array {
  const cluster = element("1f43b675", concatBytes([element("e7", Uint8Array.of(0)), clusterChild]));
  return concatBytes([header, element("18538067", concatBytes([tracks, cluster]))]);
}

function webmTwoClusters(firstChild: Uint8Array, secondChild: Uint8Array): Uint8Array {
  const first = element("1f43b675", concatBytes([element("e7", Uint8Array.of(0)), firstChild]));
  const second = element("1f43b675", concatBytes([element("e7", Uint8Array.of(1)), secondChild]));
  return concatBytes([header, element("18538067", concatBytes([tracks, first, second]))]);
}

describe('WebM block track media kind (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("requires a real track number on SimpleBlock and BlockGroup Block payload alike", () => {
    expect(mediaOf(webm(element("a3", blockPayload(0x81))), true).kind).toBe(videoKind);
    expect(mediaOf(webm(element("a0", element("a1", blockPayload(0x81)))), true).kind).toBe(videoKind);
    for (const firstByte of [0x00, 0x80, 0xff]) {
      expect(mediaOf(webm(element("a3", blockPayload(firstByte))), true).kind).toBe(noKind);
      expect(mediaOf(webm(element("a0", element("a1", blockPayload(firstByte)))), true).kind).toBe(noKind);
    }
  });

  it("counts a payload that arrives in a later cluster", () => {
    const small = element("a3", Uint8Array.of(0x81, 0, 0, 0x80));
    expect(mediaOf(webmTwoClusters(small, element("a3", blockPayload(0x81))), true).kind).toBe(videoKind);
    expect(mediaOf(webmTwoClusters(small, small), true).kind).toBe(noKind);
  });
});
