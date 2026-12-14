// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

function webpChunk(type: string, payload: Uint8Array): Uint8Array {
  const bytes = new Uint8Array(8 + payload.length + (payload.length % 2));
  for (let index = 0; index < 4; index += 1) {
    bytes[index] = type.charCodeAt(index);
  }
  new DataView(bytes.buffer).setUint32(4, payload.length, true);
  bytes.set(payload, 8);
  return bytes;
}

function webpDocument(chunks: ReadonlyArray<Uint8Array>): Uint8Array {
  const bodyLength = chunks.reduce((sum, part) => sum + part.length, 0);
  const bytes = new Uint8Array(12 + bodyLength);
  bytes.set([..."RIFF"].map((character) => character.charCodeAt(0)), 0);
  new DataView(bytes.buffer).setUint32(4, 4 + bodyLength, true);
  bytes.set([..."WEBP"].map((character) => character.charCodeAt(0)), 8);
  let offset = 12;
  for (const part of chunks) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function vp8xChunk(width = 640, height = 360): Uint8Array {
  const payload = new Uint8Array(10);
  payload[0] = 0x02;
  payload[4] = (width - 1) & 0xff;
  payload[5] = ((width - 1) >> 8) & 0xff;
  payload[6] = ((width - 1) >> 16) & 0xff;
  payload[7] = (height - 1) & 0xff;
  payload[8] = ((height - 1) >> 8) & 0xff;
  payload[9] = ((height - 1) >> 16) & 0xff;
  return webpChunk("VP8X", payload);
}

describe("WebP cumulative ANMF payload and ranged chunk headers", () => {
  it("accumulates ANMF bytes across frames and accepts ranged cutoffs inside trailing chunk headers", () => {
    const smallFrames = webpDocument([
      vp8xChunk(),
      webpChunk("ANIM", new Uint8Array(6)),
      webpChunk("ANMF", new Uint8Array(110).fill(1)),
      webpChunk("ANMF", new Uint8Array(110).fill(2)),
      webpChunk("ANMF", new Uint8Array(110).fill(3)),
    ]);
    expect(mediaKind(smallFrames, true)).toBe("image");

    const fullAnimated = webpDocument([
      vp8xChunk(),
      webpChunk("ANIM", new Uint8Array(6)),
      webpChunk("ANMF", new Uint8Array(400).fill(7)),
      webpChunk("EXIF", new Uint8Array(200).fill(9)),
    ]);
    const cutoffInTrailingHeader = fullAnimated.subarray(0, 12 + 18 + 14 + 408 + 4);
    expect(mediaKind(cutoffInTrailingHeader, false)).toBe("image");
    expect(mediaKind(cutoffInTrailingHeader, true)).toBeNull();

    const splitFrames = webpDocument([
      vp8xChunk(),
      webpChunk("ANIM", new Uint8Array(6)),
      webpChunk("ANMF", new Uint8Array(140).fill(3)),
      webpChunk("ANMF", new Uint8Array(400).fill(4)),
    ]);
    expect(mediaKind(splitFrames.subarray(0, 12 + 18 + 14 + 148 + 8 + 150), false)).toBe("image");
  });

  it("rejects insufficient total ANMF payload and non-ASCII trailing chunk FourCCs", () => {
    const tooSmall = webpDocument([
      vp8xChunk(),
      webpChunk("ANIM", new Uint8Array(6)),
      webpChunk("ANMF", new Uint8Array(80)),
      webpChunk("ANMF", new Uint8Array(80)),
    ]);
    expect(mediaKind(tooSmall, true)).toBeNull();

    const headerOnlyFrames = webpDocument([
      vp8xChunk(),
      webpChunk("ANIM", new Uint8Array(6)),
      ...Array.from({ length: 16 }, () => webpChunk("ANMF", new Uint8Array(16))),
    ]);
    expect(mediaKind(headerOnlyFrames, true)).toBeNull();

    const smallVp8l = new Uint8Array(150);
    smallVp8l[0] = 0x2f;
    new DataView(smallVp8l.buffer).setUint32(1, (639 & 0x3fff) | ((359 & 0x3fff) << 14), true);
    const duplicateStill = webpDocument([vp8xChunk(), webpChunk("VP8L", smallVp8l), webpChunk("VP8L", smallVp8l)]);
    expect(mediaKind(duplicateStill, true)).toBeNull();
    const mixedStillAndAnmf = webpDocument([vp8xChunk(), webpChunk("VP8L", smallVp8l), webpChunk("ANMF", new Uint8Array(150))]);
    expect(mediaKind(mixedStillAndAnmf, true)).toBeNull();

    const garbageChunk = webpDocument([
      vp8xChunk(),
      webpChunk("ANIM", new Uint8Array(6)),
      webpChunk("ANMF", new Uint8Array(400).fill(7)),
      webpChunk("EXIF", new Uint8Array(200)),
    ]).slice(0, 12 + 18 + 14 + 408 + 12);
    garbageChunk[12 + 18 + 14 + 408] = 0x00;
    garbageChunk[12 + 18 + 14 + 408 + 1] = 0xff;
    expect(mediaKind(garbageChunk, false)).toBeNull();

    const garbagePartialHeader = garbageChunk.subarray(0, 12 + 18 + 14 + 408 + 3);
    expect(mediaKind(garbagePartialHeader, false)).toBeNull();
  });
});
