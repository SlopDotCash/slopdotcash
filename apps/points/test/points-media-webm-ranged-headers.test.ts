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
const blockSizes = [4000, 120, 600, 120, 600];
const blocks = blockSizes.map((size, index) => simpleBlock(index % 2 === 0 ? 1 : 2, size));
const firstCluster = element("1f43b675", concatBytes([element("e7", Uint8Array.of(0)), ...blocks]));
const secondCluster = element("1f43b675", concatBytes([element("e7", Uint8Array.of(0x13, 0x88)), simpleBlock(1, 4000)]));
const body = concatBytes([tracks, firstCluster, secondCluster]);
const recording = concatBytes([header, hexBytes("18538067"), ebmlSize(body.length), body]);
const unknownSizeRecording = concatBytes([header, hexBytes("18538067"), Uint8Array.of(0x7f, 0xff), body]);
const unknownSizeClusterBody = concatBytes([
  tracks,
  hexBytes("1f43b67501ffffffffffffff"),
  element("e7", Uint8Array.of(0)),
  ...blocks,
  hexBytes("1f43b67501ffffffffffffff"),
  element("e7", Uint8Array.of(0x13, 0x88)),
  simpleBlock(1, 4000),
]);
const unknownSizeClusterRecording = concatBytes([header, hexBytes("1853806701ffffffffffffff"), unknownSizeClusterBody]);
const unknownSizeClusterBlockPayloadAt = unknownSizeClusterRecording.length - 4000;
const unknownSizeClusterFirstPayloadAt = header.length + 12 + tracks.length + 12 + element("e7", Uint8Array.of(0)).length + (blocks[0].length - blockSizes[0]);
const firstClusterBlocksAt = header.length + 4 + ebmlSize(body.length).length + tracks.length + (firstCluster.length - blocks.reduce((sum, block) => sum + block.length, 0));
const secondClusterAt = header.length + 4 + ebmlSize(body.length).length + tracks.length + firstCluster.length;
const firstBlockPayloadAt = firstClusterBlocksAt + (blocks[0].length - blockSizes[0]);
const secondClusterHeaderLength =
  "1f43b675".length / 2 + ebmlSize(element("e7", Uint8Array.of(0x13, 0x88)).length + simpleBlock(1, 4000).length).length;
const secondBlockPayloadAt = secondClusterAt + secondClusterHeaderLength + element("e7", Uint8Array.of(0x13, 0x88)).length + (simpleBlock(1, 4000).length - 4000);

function blockHeaderCuts(): ReadonlyArray<number> {
  const cuts: number[] = [];
  let offset = firstClusterBlocksAt + blocks[0].length;
  blocks.slice(1).forEach((block, index) => {
    const headerLength = block.length - blockSizes[index + 1];
    for (let cut = offset + 1; cut < offset + headerLength; cut += 1) cuts.push(cut);
    offset += block.length;
  });
  return cuts;
}

describe("points WebM ranged prefix that ends inside an element header", () => {
  it("recognizes the complete recording as video", () => {
    expect(mediaOf(recording, true).kind).toBe(videoKind);
  });

  it("keeps a ranged prefix a video when the cut lands inside a later SimpleBlock header", () => {
    const cuts = blockHeaderCuts();
    expect(cuts.length).toBeGreaterThan(0);
    for (const cut of cuts) expect([cut, mediaOf(recording.subarray(0, cut), false).kind]).toEqual([cut, videoKind]);
  });

  it("keeps a ranged prefix a video when the cut lands inside the next Cluster header", () => {
    for (let cut = secondClusterAt + 1; cut < secondClusterAt + 6; cut += 1) {
      expect([cut, mediaOf(recording.subarray(0, cut), false).kind]).toEqual([cut, videoKind]);
    }
  });

  it("still refuses the same cuts when the response claims to be the whole file", () => {
    for (const cut of [...blockHeaderCuts(), secondClusterAt + 1, secondClusterAt + 5]) expect(mediaOf(recording.subarray(0, cut), true).kind).toBe(noKind);
  });

  it("still refuses a prefix whose last element header is malformed rather than cut", () => {
    const cut = firstClusterBlocksAt + blocks[0].length;
    expect(mediaOf(concatBytes([recording.subarray(0, cut), Uint8Array.of(0x00, 0x81)]), false).kind).toBe(noKind);
    expect(mediaOf(concatBytes([recording.subarray(0, cut), hexBytes("a301fffffffffffffe")]), false).kind).toBe(noKind);
  });

  it("refuses every proper prefix when the response claims to be the whole file", () => {
    for (let cut = 0; cut < recording.length; cut += 1) {
      expect([cut, mediaOf(recording.subarray(0, cut), true).kind]).toEqual([cut, noKind]);
    }
    expect(mediaOf(recording, true).kind).toBe(videoKind);
  });

  it("refuses a prefix cut inside the first SimpleBlock payload when the response claims to be the whole file", () => {
    for (let cut = firstBlockPayloadAt + 256; cut < firstBlockPayloadAt + blockSizes[0]; cut += 1) {
      expect([cut, mediaOf(recording.subarray(0, cut), true).kind]).toEqual([cut, noKind]);
    }
  });

  it("keeps the same mid-payload prefix a video for a ranged response", () => {
    for (let cut = firstBlockPayloadAt + 256; cut < firstBlockPayloadAt + blockSizes[0]; cut += 37) {
      expect([cut, mediaOf(recording.subarray(0, cut), false).kind]).toEqual([cut, videoKind]);
    }
  });

  it("refuses a prefix cut inside the second Cluster block payload when the response claims to be the whole file", () => {
    const cut = secondBlockPayloadAt + 300;
    expect(mediaOf(recording.subarray(0, cut), true).kind).toBe(noKind);
    expect(mediaOf(recording.subarray(0, cut), false).kind).toBe(videoKind);
  });

  it("recognizes the complete recording with an unknown-size Segment as video", () => {
    expect(mediaOf(unknownSizeRecording, true).kind).toBe(videoKind);
    expect(mediaOf(unknownSizeRecording, false).kind).toBe(videoKind);
  });

  it("refuses a prefix of the unknown-size-Segment recording cut inside the second Cluster block payload when the response claims to be the whole file", () => {
    for (let cut = secondBlockPayloadAt + 256; cut < secondBlockPayloadAt + 4000; cut += 1) {
      expect([cut, mediaOf(unknownSizeRecording.subarray(0, cut), true).kind]).toEqual([cut, noKind]);
    }
    expect(mediaOf(unknownSizeRecording.subarray(0, secondBlockPayloadAt + 300), false).kind).toBe(videoKind);
  });

  it("recognizes a MediaRecorder recording with unknown-size Segment and Clusters as video", () => {
    expect(mediaOf(unknownSizeClusterRecording, true).kind).toBe(videoKind);
    expect(mediaOf(unknownSizeClusterRecording, false).kind).toBe(videoKind);
  });

  it("refuses every proper prefix of the unknown-size-Cluster recording cut inside an element when the response claims to be the whole file", () => {
    const blocksAt = unknownSizeClusterFirstPayloadAt - (blocks[0].length - blockSizes[0]);
    const blockEnds = blocks.map((_, index) => blocksAt + blocks.slice(0, index + 1).reduce((sum, block) => sum + block.length, 0));
    const lastBlockEnd = blockEnds[blockEnds.length - 1];
    const wholeFilePrefixes = [...blockEnds, lastBlockEnd + 12, lastBlockEnd + 12 + element("e7", Uint8Array.of(0x13, 0x88)).length];
    const accepted: number[] = [];
    for (let cut = 0; cut < unknownSizeClusterRecording.length; cut += 1) {
      if (mediaOf(unknownSizeClusterRecording.subarray(0, cut), true).kind !== noKind) accepted.push(cut);
    }
    expect(accepted).toEqual(wholeFilePrefixes);
  });

  it("keeps a ranged prefix of the unknown-size-Cluster recording cut mid-payload a video", () => {
    for (const from of [unknownSizeClusterFirstPayloadAt, unknownSizeClusterBlockPayloadAt]) {
      for (let cut = from + 256; cut < from + 4000; cut += 37) {
        expect([cut, mediaOf(unknownSizeClusterRecording.subarray(0, cut), false).kind]).toEqual([cut, videoKind]);
      }
    }
  });
});
