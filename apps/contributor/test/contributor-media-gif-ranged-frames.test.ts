// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { mediaKind } from "../src/artifacts/media.ts";

function concatBytes(parts: ReadonlyArray<Uint8Array>): Uint8Array {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function gifHeader(width = 640, height = 360): Uint8Array {
  const bytes = new Uint8Array(13);
  bytes.set([..."GIF89a"].map((character) => character.charCodeAt(0)), 0);
  bytes[6] = width & 0xff;
  bytes[7] = (width >> 8) & 0xff;
  bytes[8] = height & 0xff;
  bytes[9] = (height >> 8) & 0xff;
  return bytes;
}

function graphicControlExtension(): Uint8Array {
  return Uint8Array.from([0x21, 0xf9, 0x04, 0x00, 0x0a, 0x00, 0x00, 0x00]);
}

function gifFrame(payloadBytes: number, width = 640, height = 360): Uint8Array {
  const descriptor = new Uint8Array(10);
  descriptor[0] = 0x2c;
  descriptor[5] = width & 0xff;
  descriptor[6] = (width >> 8) & 0xff;
  descriptor[7] = height & 0xff;
  descriptor[8] = (height >> 8) & 0xff;
  const parts: Uint8Array[] = [descriptor, Uint8Array.of(8)];
  let remaining = payloadBytes;
  while (remaining > 0) {
    const size = Math.min(255, remaining);
    const block = new Uint8Array(1 + size);
    block[0] = size;
    block.fill(0x55, 1);
    parts.push(block);
    remaining -= size;
  }
  parts.push(Uint8Array.of(0));
  return concatBytes(parts);
}

describe("animated GIF ranged prefix and multi-frame media kind", () => {
  it("accumulates LZW payload across frames and accepts ranged cutoffs inside later extensions or descriptors", () => {
    const trailer = Uint8Array.of(0x3b);

    // Complete animated GIF where 4 frames carry 100 B each (400 B total >= 256 B).
    const multiSmallFrames = concatBytes([
      gifHeader(),
      graphicControlExtension(),
      gifFrame(100),
      graphicControlExtension(),
      gifFrame(100),
      graphicControlExtension(),
      gifFrame(100),
      graphicControlExtension(),
      gifFrame(100),
      trailer,
    ]);
    expect(mediaKind(multiSmallFrames, true)).toBe("image");

    // Ranged prefix whose cutoff lands inside a subsequent frame's Graphic Control Extension or Image Descriptor.
    const frame1 = gifFrame(1024);
    const animated = concatBytes([
      gifHeader(),
      graphicControlExtension(),
      frame1,
      graphicControlExtension(),
      gifFrame(1024),
      trailer,
    ]);
    const cutoffInGce = animated.subarray(0, 13 + 8 + frame1.length + 4);
    const cutoffInDescriptor = animated.subarray(0, 13 + 8 + frame1.length + 8 + 5);
    expect(mediaKind(cutoffInGce, false)).toBe("image");
    expect(mediaKind(cutoffInDescriptor, false)).toBe("image");
    expect(mediaKind(cutoffInGce, true)).toBeNull();

    // Ranged prefix splitting >= 256 B across frame 1 (140 B) and a truncated frame 2 (150 B).
    const frameSmall = gifFrame(140);
    const splitFrames = concatBytes([gifHeader(), frameSmall, gifFrame(300), trailer]);
    expect(mediaKind(splitFrames.subarray(0, 13 + frameSmall.length + 10 + 1 + 1 + 150), false)).toBe("image");
  });

  it("still rejects insufficient total payload, unknown markers, and invalid LZW code sizes", () => {
    const trailer = Uint8Array.of(0x3b);

    const tooSmall = concatBytes([gifHeader(), gifFrame(80), gifFrame(80), trailer]);
    expect(mediaKind(tooSmall, true)).toBeNull();

    const corruptMarker = concatBytes([gifHeader(), gifFrame(512), Uint8Array.from([0xff, 0x00, 0x01])]);
    expect(mediaKind(corruptMarker, false)).toBeNull();

    const badCodeSize = concatBytes([
      gifHeader(),
      gifFrame(512),
      Uint8Array.from([0x2c, 0, 0, 0, 0, 10, 0, 10, 0, 0, 9, 1, 0]),
    ]);
    expect(mediaKind(badCodeSize, false)).toBeNull();
  });
});
