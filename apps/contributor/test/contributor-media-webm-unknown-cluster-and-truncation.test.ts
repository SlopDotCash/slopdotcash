// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { judgeBody, mediaKind } from "../src/artifacts/media.ts";

const unknownSize8 = Uint8Array.of(0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff);
const unknownSize1 = Uint8Array.of(0xff);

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

function unknownElement(idHex: string, payload: Uint8Array, sizeBytes: Uint8Array = unknownSize8): Uint8Array {
  return concatBytes([hexBytes(idHex), sizeBytes, payload]);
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
      element("e0", concatBytes([element("b0", Uint8Array.of(0x02, 0x80)), element("ba", Uint8Array.of(0x01, 0x68))])),
    ]),
  ),
);

const walkthroughExpectation = {
  rowId: "walkthrough-video",
  expectedKind: "video" as const,
  extension: ".webm",
  fullContentLimit: undefined,
};

describe("WebM unknown-size clusters, complete-file truncation, and multi-cluster validation", () => {
  it("recognizes multi-cluster live/MediaRecorder WebM videos whose Clusters use EBML unknown size", () => {
    const cluster1 = unknownElement("1f43b675", concatBytes([element("e7", Uint8Array.of(0)), simpleBlock(1, 48)]));
    const cluster2 = unknownElement("1f43b675", concatBytes([element("e7", Uint8Array.of(0x03, 0xe8)), simpleBlock(1, 18_000)]));
    const cues = element("1c53bb6b", element("bb", element("b3", Uint8Array.of(0))));
    const liveWebm = concatBytes([header, unknownElement("18538067", concatBytes([tracks, cluster1, cluster2, cues]))]);

    expect(mediaKind(liveWebm, true)).toBe("video");
    expect(mediaKind(liveWebm.subarray(0, 16_500), false)).toBe("video");

    const completeVerdict = judgeBody(
      {
        status: 200,
        contentType: "video/webm",
        contentLength: String(liveWebm.length),
        contentRange: undefined,
        bytes: liveWebm,
        ended: true,
      },
      walkthroughExpectation,
    );
    expect(completeVerdict).toEqual({ valid: true, complete: true, document: false });

    const emptyCluster = unknownElement("1f43b675", new Uint8Array(0), unknownSize1);
    const payloadCluster = unknownElement("1f43b675", concatBytes([element("e7", Uint8Array.of(1)), simpleBlock(1, 600)]), unknownSize1);
    const thirdCluster = unknownElement("1f43b675", concatBytes([element("e7", Uint8Array.of(2)), simpleBlock(1, 600)]), unknownSize8);
    const threeClusters = concatBytes([header, unknownElement("18538067", concatBytes([tracks, emptyCluster, payloadCluster, thirdCluster]))]);
    expect(mediaKind(threeClusters, true)).toBe("video");
    const thirdClusterStart = threeClusters.length - thirdCluster.length;
    expect(mediaKind(threeClusters.subarray(0, thirdClusterStart + 2), false)).toBe("video");
    expect(mediaKind(threeClusters.subarray(0, thirdClusterStart + 6), false)).toBe("video");
    expect(mediaKind(threeClusters.subarray(0, thirdClusterStart + 6), true)).toBeNull();
  });

  it("refuses complete WebM responses truncated mid-payload or followed by trailing garbage", () => {
    const cluster1 = element("1f43b675", concatBytes([element("e7", Uint8Array.of(0)), simpleBlock(1, 10_000)]));
    const cluster2 = element("1f43b675", concatBytes([element("e7", Uint8Array.of(1)), simpleBlock(1, 10_000)]));
    const knownSegmentWebm = concatBytes([header, element("18538067", concatBytes([tracks, cluster1, cluster2]))]);

    expect(mediaKind(knownSegmentWebm, true)).toBe("video");

    const cutMidCluster2 = knownSegmentWebm.subarray(0, knownSegmentWebm.length - 500);
    expect(mediaKind(cutMidCluster2, false)).toBe("video");
    expect(mediaKind(cutMidCluster2, true)).toBeNull();

    const truncatedVerdict = judgeBody(
      {
        status: 200,
        contentType: "video/webm",
        contentLength: String(cutMidCluster2.length),
        contentRange: undefined,
        bytes: cutMidCluster2,
        ended: true,
      },
      walkthroughExpectation,
    );
    expect(truncatedVerdict.valid).toBe(false);
    if (!truncatedVerdict.valid) expect(truncatedVerdict.status).toBe("artifact-kind-mismatch");

    const liveWebm = concatBytes([
      header,
      unknownElement(
        "18538067",
        concatBytes([
          tracks,
          unknownElement("1f43b675", concatBytes([element("e7", Uint8Array.of(0)), simpleBlock(1, 18_000)])),
        ]),
      ),
    ]);
    const cutMidLiveBlock = liveWebm.subarray(0, liveWebm.length - 500);
    expect(mediaKind(cutMidLiveBlock, false)).toBe("video");
    expect(mediaKind(cutMidLiveBlock, true)).toBeNull();

    const withTrailingGarbage = concatBytes([knownSegmentWebm, Uint8Array.of(0xde, 0xad, 0xbe, 0xef)]);
    expect(mediaKind(withTrailingGarbage, true)).toBeNull();
  });

  it("refuses malformed later clusters and unknown-size leaf elements", () => {
    const validCluster1 = element("1f43b675", concatBytes([element("e7", Uint8Array.of(0)), simpleBlock(1, 1000)]));
    const corruptCluster2 = element("1f43b675", Uint8Array.of(0x00, 0x81, 0xaa, 0xbb));
    const corruptLaterCluster = concatBytes([header, element("18538067", concatBytes([tracks, validCluster1, corruptCluster2]))]);
    expect(mediaKind(corruptLaterCluster, true)).toBeNull();
    expect(mediaKind(corruptLaterCluster, false)).toBeNull();

    const unknownSizeSimpleBlock = concatBytes([
      header,
      unknownElement(
        "18538067",
        concatBytes([
          tracks,
          unknownElement("1f43b675", concatBytes([element("e7", Uint8Array.of(0)), unknownElement("a3", new Uint8Array(600).fill(0x81), unknownSize1)])),
        ]),
      ),
    ]);
    expect(mediaKind(unknownSizeSimpleBlock, true)).toBeNull();
    expect(mediaKind(unknownSizeSimpleBlock, false)).toBeNull();
  });
});
