// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, mediaOf, noKind, videoKind } from "../src/collect/evidence/media.ts";

function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

function hexBytes(hex: string): Uint8Array {
  return Uint8Array.from({ length: hex.length / 2 }, (_, index) => Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16));
}

function ebmlSize(length: number): Uint8Array {
  if (length < 0x7f) return Uint8Array.of(0x80 | length);
  if (length < 0x3fff) return Uint8Array.of(0x40 | (length >> 8), length & 0xff);
  return Uint8Array.of(0x10, (length >> 16) & 0xff, (length >> 8) & 0xff, length & 0xff);
}

function element(idHex: string, payload: Uint8Array): Uint8Array {
  return joined([hexBytes(idHex), ebmlSize(payload.length), payload]);
}

const header = element("1a45dfa3", joined([
  element("4286", Uint8Array.of(1)),
  element("42f7", Uint8Array.of(1)),
  element("42f2", Uint8Array.of(4)),
  element("42f3", Uint8Array.of(8)),
  element("4282", new TextEncoder().encode("webm")),
  element("4287", Uint8Array.of(2)),
  element("4285", Uint8Array.of(2)),
]));

function trackEntry(number: number | null, uid: number | null): Uint8Array {
  const parts: Uint8Array[] = [];
  if (number !== null) parts.push(element("d7", Uint8Array.of(number)));
  if (uid !== null) parts.push(element("73c5", Uint8Array.of(uid)));
  parts.push(element("83", Uint8Array.of(1)));
  parts.push(element("e0", joined([
    element("b0", Uint8Array.of(0x02, 0x80)),
    element("ba", Uint8Array.of(0x01, 0x68)),
  ])));
  return element("ae", joined(parts));
}

function webm(entries: ReadonlyArray<Uint8Array>): Uint8Array {
  const tracks = element("1654ae6b", joined(entries));
  const block = new Uint8Array(300).fill(0x5a);
  block.set([0x81, 0, 0, 0x80]);
  const cluster = element("1f43b675", joined([element("e7", Uint8Array.of(0)), element("a3", block)]));
  return joined([header, element("18538067", joined([tracks, cluster]))]);
}

describe('WebM track identity (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("requires TrackNumber and TrackUID values to be unique, and TrackNumber nonzero", () => {
    expect(mediaOf(webm([trackEntry(1, 1)]), true).kind).toBe(videoKind);
    expect(mediaOf(webm([trackEntry(1, 1), trackEntry(2, 2)]), true).kind).toBe(videoKind);
    expect(mediaOf(webm([trackEntry(1, 0)]), true).kind).toBe(videoKind);
    expect(mediaOf(webm([trackEntry(null, null)]), true).kind).toBe(videoKind);
    expect(mediaOf(webm([trackEntry(null, null), trackEntry(1, 1)]), true).kind).toBe(videoKind);
    expect(mediaOf(webm([trackEntry(1, 1), trackEntry(1, 2)]), true).kind).toBe(noKind);
    expect(mediaOf(webm([trackEntry(1, 1), trackEntry(2, 1)]), true).kind).toBe(noKind);
    expect(mediaOf(webm([trackEntry(0, 1)]), true).kind).toBe(noKind);
  });
});
