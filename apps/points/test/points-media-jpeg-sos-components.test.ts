// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, mediaOf, noKind } from "../src/collect/evidence/media.ts";

function jpeg(sosPayload: Uint8Array): Uint8Array {
  const sof = Uint8Array.of(0xff, 0xc0, 0, 17, 8, 1, 0x68, 2, 0x80, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1);
  const sos = new Uint8Array(4 + sosPayload.length);
  sos.set([0xff, 0xda, 0, sosPayload.length + 2]);
  sos.set(sosPayload, 4);
  const bytes = new Uint8Array(2 + sof.length + sos.length + 300 + 2);
  bytes.set([0xff, 0xd8]);
  bytes.set(sof, 2);
  bytes.set(sos, 2 + sof.length);
  bytes.fill(0x11, 2 + sof.length + sos.length, bytes.length - 2);
  bytes.set([0xff, 0xd9], bytes.length - 2);
  return bytes;
}

describe('JPEG scan components (spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum")', () => {
  it("requires the scan to name frame components, each once", () => {
    expect(mediaOf(jpeg(Uint8Array.of(3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0)), true ).kind).toBe(imageKind);
    expect(mediaOf(jpeg(Uint8Array.of(1, 1, 0, 0, 63, 0)), true ).kind).toBe(imageKind);
    expect(mediaOf(jpeg(Uint8Array.of(1, 9, 0, 0, 63, 0)), true).kind).toBe(noKind);
    expect(mediaOf(jpeg(Uint8Array.of()), true).kind).toBe(noKind);
    expect(mediaOf(jpeg(Uint8Array.of(2, 1, 0, 1, 0, 0, 63, 0)), true).kind).toBe(noKind);
    expect(mediaOf(jpeg(Uint8Array.of(4, 1, 0, 2, 0, 3, 0, 1, 0, 0, 63, 0)), true).kind).toBe(noKind);
  });
});
