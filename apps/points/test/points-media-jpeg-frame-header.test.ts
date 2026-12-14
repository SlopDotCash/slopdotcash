// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, mediaOf, noKind, videoKind } from "../src/collect/evidence/media.ts";

function jpeg(sofExtra = 0, quantizers: ReadonlyArray<number> = [0, 1, 1]): Uint8Array {
  const segmentLength = 17 + sofExtra;
  const sof = new Uint8Array(2 + segmentLength);
  sof.set([0xff, 0xc0, segmentLength >> 8, segmentLength & 0xff, 8, 1, 0x68, 2, 0x80, 3, 1, 0x22, quantizers[0] ?? 0, 2, 0x11, quantizers[1] ?? 0, 3, 0x11, quantizers[2] ?? 0]);
  const sos = Uint8Array.of(0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0);
  const bytes = new Uint8Array(2 + sof.length + sos.length + 300 + 2);
  bytes.set([0xff, 0xd8]);
  bytes.set(sof, 2);
  bytes.set(sos, 2 + sof.length);
  bytes.fill(0x11, 2 + sof.length + sos.length, bytes.length - 2);
  bytes.set([0xff, 0xd9], bytes.length - 2);
  return bytes;
}

describe('JPEG frame header (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("requires exactly 8 + 3 * components bytes and quantizer selectors 0-3", () => {
    expect(mediaOf(jpeg(), true).kind).toBe(imageKind);
    expect(mediaOf(jpeg(0, [3, 2, 0]), true).kind).toBe(imageKind);
    expect(mediaOf(jpeg(1), true).kind).toBe(noKind);
    expect(mediaOf(jpeg(3), true).kind).toBe(noKind);
    expect(mediaOf(jpeg(0, [4, 1, 1]), true).kind).toBe(noKind);
    expect(mediaOf(jpeg(0, [0, 1, 9]), true).kind).toBe(noKind);
  });
});
