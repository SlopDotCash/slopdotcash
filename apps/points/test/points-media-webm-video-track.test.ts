// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { mediaOf, noKind, videoKind } from "../src/collect/evidence/media.ts";

function hexBytes(hex: string): Uint8Array {
  return Uint8Array.from({ length: hex.length / 2 }, (_, index) => Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16));
}

function joined(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { bytes.set(part, offset); offset += part.length; }
  return bytes;
}

function ebmlSize(length: number): Uint8Array {
  return length < 0x7f ? Uint8Array.of(0x80 | length) : Uint8Array.of(0x40 | (length >> 8), length & 0xff);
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

const tracks = element("1654ae6b", element("ae", joined([
  element("d7", Uint8Array.of(1)),
  element("73c5", Uint8Array.of(1)),
  element("83", Uint8Array.of(1)),
  element("e0", joined([element("b0", Uint8Array.of(0x02, 0x80)), element("ba", Uint8Array.of(0x01, 0x68))])),
])));

function webm(trackByte: number, grouped = false): Uint8Array {
  const payload = new Uint8Array(300).fill(0x5a);
  payload.set([trackByte, 0, 0, 0x80]);
  const block = grouped ? element("a0", element("a1", payload)) : element("a3", payload);
  const cluster = element("1f43b675", joined([element("e7", Uint8Array.of(0)), block]));
  return joined([header, element("18538067", joined([tracks, cluster]))]);
}

describe('WebM block track (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("requires cluster payload on a declared video track", () => {
    expect(mediaOf(webm(0x81), true ).kind).toBe(videoKind);
    expect(mediaOf(webm(0x81, true), true ).kind).toBe(videoKind);
    expect(mediaOf(webm(0x82), true).kind).toBe(noKind);
    expect(mediaOf(webm(0x82, true), true).kind).toBe(noKind);
  });
});
