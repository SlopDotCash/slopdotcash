// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
// Spec citation (WebM/Matroska EBML): a Segment carries its media frames in
// Cluster elements, whose Timestamp and SimpleBlock children hold the actual
// audio/video data, while Tracks only describes the streams. A WebM whose
// Segment has Tracks but no Cluster contains no frame at all, so it is not
// well-formed media.
import { describe, expect, it } from "vitest";
import { wellFormedImage } from "../src/scanner/inspect/images.ts";

const element = (id: ReadonlyArray<number>, payload: ReadonlyArray<number>): number[] => [
  ...id,
  0x80 | payload.length,
  ...payload,
];
const head = element([0x1a, 0x45, 0xdf, 0xa3], element([0x42, 0x82], [0x77, 0x65, 0x62, 0x6d]));
const info = element([0x15, 0x49, 0xa9, 0x66], element([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]));
const tracks = element(
  [0x16, 0x54, 0xae, 0x6b],
  element([0xae], [...element([0xd7], [1]), ...element([0x83], [1])]),
);
const cluster = element(
  [0x1f, 0x43, 0xb6, 0x75],
  [...element([0xe7], [0]), ...element([0xa3], [0x81, 0, 0, 0x80])],
);
const cues = element([0x1c, 0x53, 0xbb, 0x6b], element([0xbb], element([0xb3], [0])));
const webm = (...parts: ReadonlyArray<ReadonlyArray<number>>): Uint8Array =>
  new Uint8Array([...head, ...element([0x18, 0x53, 0x80, 0x67], parts.flatMap((part) => [...part]))]);

describe("scanner WebM Segment carries a Cluster (WebM/Matroska: Cluster holds the media frames) (spec/security/admission.md, \"Every reviewed batch covers the next unreviewed inventory entries\")", () => {
  it("admits a WebM whose Segment has Tracks and a Cluster", () => {
    expect(wellFormedImage("a.webm", webm(tracks, cluster))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(info, tracks, cluster))).toBe("webm");
    expect(wellFormedImage("a.webm", webm(tracks, cluster, cluster))).toBe("webm");
  });
  it("rejects a WebM whose Segment has no Cluster", () => {
    expect(wellFormedImage("a.webm", webm(tracks))).toBeNull();
    expect(wellFormedImage("a.webm", webm(info, tracks))).toBeNull();
    expect(wellFormedImage("a.webm", webm(tracks, cues))).toBeNull();
  });
});
