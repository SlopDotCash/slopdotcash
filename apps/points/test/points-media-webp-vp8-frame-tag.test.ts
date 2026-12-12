// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { imageKind, noKind, webpMedia } from "../src/collect/evidence/media.ts";

function lossyWebp(frameTag: number): Uint8Array {
  const payload = new Uint8Array(300).fill(7);
  payload[0] = frameTag;
  payload[1] = 0;
  payload[2] = 0;
  payload[3] = 0x9d;
  payload[4] = 0x01;
  payload[5] = 0x2a;
  payload[6] = 640 & 0xff;
  payload[7] = (640 >> 8) & 0xff;
  payload[8] = 360 & 0xff;
  payload[9] = (360 >> 8) & 0xff;
  const bytes = new Uint8Array(12 + 8 + payload.length);
  bytes.set([..."RIFF"].map((character) => character.charCodeAt(0)), 0);
  new DataView(bytes.buffer).setUint32(4, 4 + 8 + payload.length, true);
  bytes.set([..."WEBPVP8 "].map((character) => character.charCodeAt(0)), 8);
  new DataView(bytes.buffer).setUint32(16, payload.length, true);
  bytes.set(payload, 20);
  return bytes;
}

describe("lossy WebP VP8 frame tag", () => {
  it("accepts a shown keyframe and refuses an interframe or a hidden frame as still evidence", () => {
    expect(webpMedia(lossyWebp(0x10), true).kind).toBe(imageKind);
    expect(webpMedia(lossyWebp(0x12), true).kind).toBe(imageKind);
    expect(webpMedia(lossyWebp(0x11), true).kind).toBe(noKind);
    expect(webpMedia(lossyWebp(0x00), true).kind).toBe(noKind);
    expect(webpMedia(lossyWebp(0x01), true).kind).toBe(noKind);
  });
});
