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
  return length < 0x7f ? Uint8Array.of(0x80 | length) : Uint8Array.of(0x40 | (length >> 8), length & 0xff);
}

function element(idHex: string, payload: Uint8Array): Uint8Array {
  return concatBytes([hexBytes(idHex), ebmlSize(payload.length), payload]);
}

const videoSettings = element(
  "e0",
  concatBytes([element("b0", Uint8Array.of(0x02, 0x80)), element("ba", Uint8Array.of(0x01, 0x68))]),
);
const videoTrack = element("ae", concatBytes([element("83", Uint8Array.of(1)), videoSettings]));
const audioTrack = element("ae", element("83", Uint8Array.of(2)));

function webm(headerChildren: ReadonlyArray<Uint8Array>, segmentChildren: ReadonlyArray<Uint8Array>): Uint8Array {
  const payload = new Uint8Array(300).fill(0x5a);
  payload[0] = 0x81;
  const cluster = element("1f43b675", element("a3", payload));
  return concatBytes([
    element("1a45dfa3", concatBytes(headerChildren)),
    element("18538067", concatBytes([...segmentChildren, cluster])),
  ]);
}

const docType = element("4282", new TextEncoder().encode("webm"));
const tracks = element("1654ae6b", videoTrack);

describe("WebM duplicate singleton elements", () => {
  it("recognizes a WebM video with one of each singleton", () => {
    expect(mediaOf(webm([docType], [tracks]), true).kind).toBe(videoKind);
  });

  it("refuses a second DocType, Tracks, TrackType, Video or PixelWidth", () => {
    const matroska = element("4282", new TextEncoder().encode("matroska"));
    expect(mediaOf(webm([docType, matroska], [tracks]), true).kind).toBe(noKind);
    expect(mediaOf(webm([docType], [tracks, element("1654ae6b", audioTrack)]), true).kind).toBe(noKind);
    const twoTypes = element("1654ae6b", element("ae", concatBytes([element("83", Uint8Array.of(1)), element("83", Uint8Array.of(2)), videoSettings])));
    expect(mediaOf(webm([docType], [twoTypes]), true).kind).toBe(noKind);
    const twoVideos = element("1654ae6b", element("ae", concatBytes([element("83", Uint8Array.of(1)), videoSettings, videoSettings])));
    expect(mediaOf(webm([docType], [twoVideos]), true).kind).toBe(noKind);
    const twoWidths = element(
      "1654ae6b",
      element(
        "ae",
        concatBytes([
          element("83", Uint8Array.of(1)),
          element("e0", concatBytes([element("b0", Uint8Array.of(0x02, 0x80)), element("b0", Uint8Array.of(0x10)), element("ba", Uint8Array.of(0x01, 0x68))])),
        ]),
      ),
    );
    expect(mediaOf(webm([docType], [twoWidths]), true).kind).toBe(noKind);
  });
});
