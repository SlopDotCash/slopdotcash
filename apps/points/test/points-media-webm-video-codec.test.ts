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
const header = element("1a45dfa3", element("4282", new TextEncoder().encode("webm")));
function webm(codec: string | null): Uint8Array {
  const parts = [element("d7", Uint8Array.of(1)), element("83", Uint8Array.of(1))];
  if (codec !== null) parts.push(element("86", new TextEncoder().encode(codec)));
  parts.push(element("e0", joined([element("b0", Uint8Array.of(0x02, 0x80)), element("ba", Uint8Array.of(0x01, 0x68))])));
  const tracks = element("1654ae6b", element("ae", joined(parts)));
  const payload = new Uint8Array(300).fill(0x5a);
  payload.set([0x81, 0, 0, 0x80]);
  const cluster = element("1f43b675", element("a3", payload));
  return joined([header, element("18538067", joined([tracks, cluster]))]);
}

describe('WebM video codec (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("requires a video CodecID on the declared video track", () => {
    expect(mediaOf(webm("V_VP9"), true).kind).toBe(videoKind);
    expect(mediaOf(webm(null), true).kind).toBe(noKind);
    expect(mediaOf(webm("A_OPUS"), true).kind).toBe(noKind);
  });
});
