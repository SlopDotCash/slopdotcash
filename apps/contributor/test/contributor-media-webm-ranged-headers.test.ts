// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody, mediaKind } from "../src/artifacts/media.ts";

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
      element("86", new TextEncoder().encode("V_VP9")),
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
const firstClusterBlocksAt = header.length + 4 + ebmlSize(body.length).length + tracks.length + (firstCluster.length - blocks.reduce((sum, block) => sum + block.length, 0));
const secondClusterAt = header.length + 4 + ebmlSize(body.length).length + tracks.length + firstCluster.length;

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

const prefixLimit = 65536;

function recordingWithBlockHeaderAt(position: number): Uint8Array {
  const segmentHeader = 4 + 4;
  const clusterHeader = 4 + 4;
  const timestamp = element("e7", Uint8Array.of(0)).length;
  const firstBlockHeader = 1 + 4;
  const firstPayload = position - (header.length + segmentHeader + tracks.length + clusterHeader + timestamp + firstBlockHeader);
  const cluster = element("1f43b675", concatBytes([element("e7", Uint8Array.of(0)), simpleBlock(1, firstPayload), simpleBlock(2, 120), simpleBlock(1, 30000)]));
  const segmentBody = concatBytes([tracks, cluster]);
  return concatBytes([header, hexBytes("18538067"), ebmlSize(segmentBody.length), segmentBody]);
}

describe("WebM ranged prefix that ends inside an element header", () => {
  it("accepts a ranged review read whose 64 KiB prefix ends one byte into a SimpleBlock header", () => {
    const upload = recordingWithBlockHeaderAt(prefixLimit - 1);
    expect(upload[prefixLimit - 1]).toBe(0xa3);
    expect(mediaKind(upload, true)).toBe("video");
    const verdict = judgeBody(
      {
        status: 206,
        contentType: "video/webm",
        contentLength: String(prefixLimit),
        contentRange: `bytes 0-${prefixLimit - 1}/${upload.length}`,
        bytes: upload.subarray(0, prefixLimit),
        ended: false,
      },
      { rowId: "walkthrough-video", expectedKind: "video", extension: ".webm", fullContentLimit: undefined },
    );
    expect(verdict).toEqual({ valid: true, complete: false, document: false });
  });

  it("is a complete video recording", () => {
    expect(mediaKind(recording, true)).toBe("video");
  });

  it("keeps a 64 KiB-style prefix a video when the cut lands inside a later SimpleBlock header", () => {
    const cuts = blockHeaderCuts();
    expect(cuts.length).toBeGreaterThan(0);
    for (const cut of cuts) expect([cut, mediaKind(recording.subarray(0, cut), false)]).toEqual([cut, "video"]);
  });

  it("keeps a prefix a video when the cut lands inside the next Cluster header", () => {
    for (let cut = secondClusterAt + 1; cut < secondClusterAt + 6; cut += 1) {
      expect([cut, mediaKind(recording.subarray(0, cut), false)]).toEqual([cut, "video"]);
    }
  });

  it("still refuses the same cuts when the response claims to be the whole file", () => {
    for (const cut of [...blockHeaderCuts(), secondClusterAt + 1, secondClusterAt + 5]) expect(mediaKind(recording.subarray(0, cut), true)).toBeNull();
  });

  it("still refuses a prefix whose last element header is malformed rather than cut", () => {
    const cut = firstClusterBlocksAt + blocks[0].length;
    expect(mediaKind(concatBytes([recording.subarray(0, cut), Uint8Array.of(0x00, 0x81)]), false)).toBeNull();
    expect(mediaKind(concatBytes([recording.subarray(0, cut), hexBytes("a301fffffffffffffe")]), false)).toBeNull();
  });
});
